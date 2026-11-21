import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, CheckCircle2, Clock, XCircle, ShieldCheck, Truck, CreditCard, MapPin, Phone, Mail } from 'lucide-react';
import { Order } from '../../../types';
import { STORE_SETTINGS } from '../../../data/mockData';
import { BanglaXpressLogo } from '../../BanglaXpressLogo';

interface PrintableOrderInvoiceProps {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onTriggerPrint: () => void;
  formattedDate: string;
}

export const PrintableOrderInvoice: React.FC<PrintableOrderInvoiceProps> = ({
  order,
  isOpen,
  onClose,
  onTriggerPrint,
  formattedDate
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanOrderId = order.id.replace('#', '');
  const invoiceNumber = `BX-INV-${cleanOrderId}`;
  const isPaid = order.paymentStatus === 'paid';
  const isCancelled = order.status === 'cancelled';
  const totalUnits = order.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  const displaySubtotal =
    order.bulkDiscount && order.bulkDiscount > 0 && order.rawSubtotal
      ? order.rawSubtotal
      : order.subtotal;

  const portalContent = (
    <div
      id="bx-printable-order-invoice-portal"
      className="fixed inset-0 z-[100] bg-slate-900/75 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex justify-center items-start print:block print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl my-auto print:my-0 print:max-w-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Toolbar (Hidden on Paper Print) */}
        <div className="mb-3 bg-slate-900 text-white px-4 py-3 rounded-xl border border-slate-700 shadow-xl flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <Printer className="w-4 h-4 text-emerald-400" />
            <div>
              <p className="text-xs font-bold">
                Printable Order Invoice — #{cleanOrderId}
              </p>
              <p className="text-[11px] text-slate-400">
                Formatted cleanly for A4 / Letter printing and PDF export
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTriggerPrint}
              className="px-4 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Close Invoice Preview"
              aria-label="Close invoice preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div
          id="bx-printable-order-invoice-sheet"
          className="bg-white text-gray-900 rounded-2xl border border-gray-200 shadow-2xl p-6 sm:p-10 space-y-6 print:border-none print:shadow-none print:rounded-none print:p-0"
        >
          {/* Invoice Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b-2 border-gray-900">
            <div className="space-y-2">
              <BanglaXpressLogo
                variant="receipt"
                size="md"
                showTagline={true}
                showWebsite={true}
              />
              <div className="text-[11px] text-gray-600 space-y-0.5 pt-1">
                <p className="font-semibold text-gray-800">{STORE_SETTINGS.address}</p>
                <p className="font-mono">
                  Hotline: {STORE_SETTINGS.phone} • Email: {STORE_SETTINGS.email}
                </p>
              </div>
            </div>

            <div className="sm:text-right space-y-1.5">
              <div className="inline-flex items-center gap-2">
                <span className="text-2xl font-black tracking-tight text-gray-900 uppercase">
                  Invoice
                </span>
              </div>
              <div className="text-xs font-mono text-gray-700 space-y-0.5">
                <p>
                  <span className="text-gray-500">Invoice No:</span>{' '}
                  <strong className="text-gray-900">{invoiceNumber}</strong>
                </p>
                <p>
                  <span className="text-gray-500">Order ID:</span>{' '}
                  <strong className="text-gray-900">#{cleanOrderId}</strong>
                </p>
                <p>
                  <span className="text-gray-500">Order Date:</span>{' '}
                  <span>{formattedDate}</span>
                </p>
              </div>

              <div className="pt-1">
                {isCancelled ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-300">
                    <XCircle className="w-3.5 h-3.5" />
                    Cancelled
                  </span>
                ) : isPaid ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Paid in Full
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-300">
                    <Clock className="w-3.5 h-3.5" />
                    Payment Due ({order.paymentMethod.toUpperCase()})
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Bill To / Ship To / Order Logistics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1">
                <Phone className="w-3 h-3" />
                <span>Billed To (Customer)</span>
              </p>
              <p className="font-bold text-sm text-gray-900">{order.customerName}</p>
              <p className="font-mono text-gray-700 font-semibold">{order.phone}</p>
              {order.altPhone && (
                <p className="font-mono text-[11px] text-gray-500">Alt: {order.altPhone}</p>
              )}
              {order.customerEmail && (
                <p className="text-[11px] text-gray-600 flex items-center gap-1 truncate">
                  <Mail className="w-3 h-3 shrink-0 text-gray-400" />
                  <span className="truncate">{order.customerEmail}</span>
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                <span>Ship To (Delivery Address)</span>
              </p>
              <p className="font-bold text-gray-900">{order.customerName}</p>
              <p className="text-gray-700 leading-snug">{order.address}</p>
              <p className="text-gray-600">
                {[order.thanaZone, order.district || order.cityDivision, 'Bangladesh']
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1">
                <Truck className="w-3 h-3" />
                <span>Fulfillment &amp; Payment</span>
              </p>
              <p className="text-gray-700">
                <span className="text-gray-500">Status:</span>{' '}
                <strong className="uppercase text-gray-900">{order.status}</strong>
              </p>
              <p className="text-gray-700">
                <span className="text-gray-500">Courier:</span>{' '}
                <strong className="text-gray-900">{order.courierName || 'Steadfast Courier'}</strong>
              </p>
              {order.trackingNumber && (
                <p className="font-mono text-[11px] text-gray-700">
                  Tracking: <strong className="text-gray-900">{order.trackingNumber}</strong>
                </p>
              )}
              <p className="text-gray-700 flex items-center gap-1">
                <CreditCard className="w-3 h-3 text-gray-400" />
                <span className="uppercase font-semibold">{order.paymentMethod}</span>
                {order.trxId && (
                  <span className="font-mono text-[10.5px] text-gray-500">
                    ({order.trxId})
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* Itemized Product Table */}
          <div className="border border-gray-300 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100 border-b border-gray-300 text-[10.5px] font-bold uppercase tracking-wider text-gray-700">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-3 text-center w-20">Qty</th>
                  <th className="py-2.5 px-3 text-right w-28">Unit Price</th>
                  <th className="py-2.5 px-3 text-right w-32">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {order.items.map((item, idx) => {
                  const lineAmount = item.originalUnitPrice
                    ? Math.max(0, item.originalUnitPrice * item.quantity - (item.bulkSavings || 0))
                    : item.price * item.quantity;

                  return (
                    <tr key={idx} className="break-inside-avoid">
                      <td className="py-3 px-3 text-center font-mono text-gray-500">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-gray-900 leading-snug">{item.name}</p>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[11px] text-gray-500">
                          {item.color && <span>Color: {item.color}</span>}
                          {item.size && <span>Size: {item.size}</span>}
                          {item.bulkDiscountPercent && item.bulkDiscountPercent > 0 && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[10px]">
                              -{item.bulkDiscountPercent}% Bulk Applied
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-gray-900">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-gray-800">
                        {item.originalUnitPrice && item.originalUnitPrice > item.price && (
                          <span className="block text-[10px] text-gray-400 line-through">
                            ৳{item.originalUnitPrice.toLocaleString()}.00
                          </span>
                        )}
                        <span>৳{item.price.toLocaleString()}.00</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-gray-900">
                        ৳{lineAmount.toLocaleString()}.00
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Notes & Financial Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start pt-1">
            {/* Notes & Guarantee */}
            <div className="sm:col-span-7 space-y-3 text-xs">
              {order.customerNotes && (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-amber-800 mb-0.5">
                    Customer Delivery Note
                  </p>
                  <p className="leading-relaxed">{order.customerNotes}</p>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1 text-[11px] text-gray-600">
                <p className="font-bold text-gray-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Terms &amp; Delivery Assurance</span>
                </p>
                <p>
                  • Please inspect the parcel contents before paying the delivery agent on Cash on Delivery orders.
                </p>
                <p>
                  • Covered under BanglaXpress 7-Day Replacement Policy for manufacturing defects.
                </p>
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="sm:col-span-5 bg-gray-50 rounded-xl border border-gray-300 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-gray-700">
                <span>Subtotal ({totalUnits} {totalUnits === 1 ? 'item' : 'items'})</span>
                <span className="font-mono font-semibold text-gray-900">
                  ৳{displaySubtotal.toLocaleString()}.00
                </span>
              </div>

              {order.bulkDiscount && order.bulkDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Bulk Volume Discount</span>
                  <span className="font-mono">-৳{order.bulkDiscount.toLocaleString()}.00</span>
                </div>
              )}

              {order.discount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    Coupon Discount {order.couponCode ? `(${order.couponCode})` : ''}
                  </span>
                  <span className="font-mono">-৳{order.discount.toLocaleString()}.00</span>
                </div>
              )}

              <div className="flex justify-between text-gray-700">
                <span>Shipping ({order.cityDivision})</span>
                <span className="font-mono font-semibold text-gray-900">
                  {order.deliveryCharge === 0
                    ? 'Free'
                    : `৳${order.deliveryCharge.toLocaleString()}.00`}
                </span>
              </div>

              <div className="flex justify-between items-baseline pt-2.5 border-t border-gray-300 text-sm font-black text-gray-900">
                <span>Total Amount</span>
                <span className="font-mono text-base">
                  ৳{order.total.toLocaleString()}.00
                </span>
              </div>

              <div className="flex justify-between text-xs text-gray-700 pt-1">
                <span>Amount Paid</span>
                <span className="font-mono font-semibold">
                  {isPaid ? `৳${order.total.toLocaleString()}.00` : '৳0.00'}
                </span>
              </div>

              <div className="flex justify-between text-xs font-bold pt-1.5 border-t border-dashed border-gray-300">
                <span className={isPaid ? 'text-emerald-700' : 'text-amber-800'}>
                  Balance Due
                </span>
                <span className={`font-mono ${isPaid ? 'text-emerald-700' : 'text-amber-800'}`}>
                  {isPaid ? '৳0.00' : `৳${order.total.toLocaleString()}.00`}
                </span>
              </div>
            </div>
          </div>

          {/* Official Footer Stamp */}
          <div className="pt-4 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10.5px] text-gray-500">
            <p>
              Computer-generated invoice from <strong>{STORE_SETTINGS.name}</strong> • No physical signature required.
            </p>
            <p className="font-mono">
              Printed: {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(portalContent, document.body);
};
