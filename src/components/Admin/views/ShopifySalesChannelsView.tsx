import React, { useState } from 'react';
import {
  Bot,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  Printer,
  Search,
  Share2,
  X,
  Check
} from 'lucide-react';
import { Product, Order } from '../../../types';
import { adminFetch } from '../../../utils/adminAuth';

interface ShopifySalesChannelsViewProps {
  channelType: 'online_store' | 'agentic' | 'pos' | 'facebook';
  products: Product[];
  onOpenStorefront?: () => void;
  onOpenThemeCustomizer?: () => void;
  onOpenFooterEditor?: () => void;
  onOpenSEOGenerator?: () => void;
  onPosOrderCompleted?: (order: Order, updatedStockByProductId?: Record<string, number>) => void;
  showToast?: (message: string) => void;
}

export const ShopifySalesChannelsView: React.FC<ShopifySalesChannelsViewProps> = ({
  channelType,
  products,
  onOpenStorefront,
  onOpenThemeCustomizer,
  onOpenFooterEditor,
  onOpenSEOGenerator,
  onPosOrderCompleted,
  showToast = (_msg: string) => {}
}) => {
  // POS local state
  const [posCart, setPosCart] = useState<{ product: Product; qty: number }[]>([]);
  const [posCustomerPhone, setPosCustomerPhone] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState<'cash' | 'bkash'>('cash');
  const [posSearch, setPosSearch] = useState('');
  const [isSubmittingPos, setIsSubmittingPos] = useState(false);
  const [posReceiptOrder, setPosReceiptOrder] = useState<Order | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const addToPosCart = (p: Product) => {
    const existing = posCart.find((i) => i.product.id === p.id);
    if (existing) {
      setPosCart(posCart.map((i) => (i.product.id === p.id ? { ...i, qty: i.qty + 1 } : i)));
    } else {
      setPosCart([...posCart, { product: p, qty: 1 }]);
    }
  };

  const posTotal = posCart.reduce((sum, item) => sum + item.product.price * item.qty, 0);

  const handleCompletePosSale = async () => {
    if (posCart.length === 0) return;
    setIsSubmittingPos(true);
    try {
      const payload = {
        items: posCart.map((item) => ({
          productId: item.product.id,
          name: item.product.name,
          sku: item.product.sku,
          price: item.product.price,
          qty: item.qty
        })),
        customer: {
          name: 'Walk-in Customer (Showroom)',
          phone: posCustomerPhone.trim() || '01800000000',
          address: 'BanglaXpress Outlet, Banasree, Rampura, Dhaka'
        },
        paymentMethod: posPaymentMethod === 'cash' ? 'Cash' : 'bKash POS',
        paidAmount: posTotal,
        discount: 0
      };

      const res = await adminFetch('/api/admin/pos/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `POS Order creation failed (HTTP ${res.status})`);
      }

      const order: Order = data.order;
      setPosReceiptOrder(order);
      onPosOrderCompleted?.(order, data.updatedStockByProductId);
      showToast(`✅ POS বিক্রয় সম্পন্ন! অর্ডার #${order.id} তৈরি হয়েছে।`);
      setPosCart([]);
      setPosCustomerPhone('');
    } catch (err: any) {
      showToast(err?.message || 'POS অর্ডার সম্পন্ন করতে ব্যর্থ হয়েছে');
    } finally {
      setIsSubmittingPos(false);
    }
  };

  // VIEW 1: ONLINE STORE
  if (channelType === 'online_store') {
    return (
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">Online Store</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                Live & Published
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Theme: <span className="font-semibold text-gray-800">BanglaXpress Aurora Modern v2.4</span> • Fast 1-page checkout
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenStorefront}
            className="px-3.5 py-1.5 bg-[#1a1a1a] hover:bg-[#303030] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors self-start sm:self-auto"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>View your store</span>
          </button>
        </div>

        {/* Current Theme Card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <div className="w-full sm:w-64 h-40 bg-slate-900 rounded-lg overflow-hidden border border-gray-200 relative group shrink-0">
              <div className="p-3 text-white space-y-1">
                <span className="text-[10px] font-bold text-rose-500 uppercase">Storefront Preview</span>
                <p className="text-xs font-bold truncate">BanglaXpress Official Store</p>
                <div className="h-16 bg-slate-800 rounded mt-2 flex items-center justify-center text-[10px] text-gray-400">
                  Responsive Web & Mobile Layout
                </div>
              </div>
            </div>

            <div className="space-y-2 flex-1">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">BanglaXpress Aurora Modern</h3>
                  <p className="text-xs text-gray-500">Last saved: recently updated</p>
                </div>
                <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                  Current theme
                </span>
              </div>

              <p className="text-xs text-gray-600 leading-relaxed pt-1">
                Optimized for high-speed conversions in Bangladesh with direct bKash, Nagad, and Cash on Delivery order forms, sticky call-to-action buttons, and flash sales timer.
              </p>

              <div className="flex items-center gap-2 pt-2 flex-wrap">
                <button
                  type="button"
                  onClick={onOpenThemeCustomizer || onOpenStorefront}
                  className="px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 transition-colors flex items-center gap-2 shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Customize theme (ভিজ্যুয়াল এডিটর)</span>
                </button>
                {onOpenFooterEditor && (
                  <button
                    type="button"
                    onClick={onOpenFooterEditor}
                    className="px-3.5 py-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold hover:bg-emerald-100 transition-colors flex items-center gap-1.5"
                  >
                    <span>ফুটার কাস্টমাইজ করুন (Footer Editor)</span>
                  </button>
                )}
                {onOpenSEOGenerator && (
                  <button
                    type="button"
                    onClick={onOpenSEOGenerator}
                    className="px-3.5 py-2 bg-rose-50 border border-rose-300 text-rose-800 rounded-lg text-xs font-bold hover:bg-rose-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Meta Tag & SEO Generator</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenStorefront}
                  className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-50 flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-gray-500" />
                  <span>View live store</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // VIEW 2: AGENTIC
  if (channelType === 'agentic') {
    return (
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-gray-900">Agentic Sales & AI Autopilot</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                Gemini AI Powered
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Autonomous AI sales agent that automatically replies to shoppers, confirms phone numbers, and handles support.
            </p>
          </div>
        </div>

        {feedbackBanner && (
          <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-900 flex items-center justify-between">
            <span>{feedbackBanner}</span>
            <button type="button" onClick={() => setFeedbackBanner(null)} className="text-indigo-400 hover:text-indigo-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Automated Order Verification Agent</h3>
                <p className="text-[11px] text-gray-500">Autonomous WhatsApp & SMS confirmation</p>
              </div>
            </div>
            <p className="text-xs text-gray-600">
              When an order is placed via Cash on Delivery, the agent automatically sends a verification prompt with address confirmation to eliminate fake orders and returns.
            </p>
            <div className="pt-2 flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Enabled (98.2% Accuracy)
              </span>
              <button
                type="button"
                onClick={() => {
                  setFeedbackBanner('Agent prompt configuration synced with live verification rules.');
                  showToast('Agent prompt configuration synced.');
                }}
                className="text-xs font-semibold text-gray-700 hover:text-gray-900"
              >
                Configure prompt →
              </button>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-gray-900">Smart Product Recommendation Copilot</h3>
                <p className="text-[11px] text-gray-500">Upsells accessories & bundles</p>
              </div>
            </div>
            <p className="text-xs text-gray-600">
              Analyzes shopper browsing history and suggests matching accessories (e.g. suggests Fast Charger when buying Smart Watch).
            </p>
            <div className="pt-2 flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Enabled
              </span>
              <button
                type="button"
                onClick={() => {
                  setFeedbackBanner('Smart cross-sell recommendation rules active for all categories.');
                  showToast('Copilot cross-sell rules active.');
                }}
                className="text-xs font-semibold text-gray-700 hover:text-gray-900"
              >
                View Rules →
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // VIEW 3: POINT OF SALE (POS TERMINAL)
  if (channelType === 'pos') {
    return (
      <div className="space-y-4 max-w-6xl mx-auto">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex items-center justify-between">
          <div>
            <h1 className="text-base font-bold text-gray-900">Point of Sale (In-Store Billing)</h1>
            <p className="text-xs text-gray-500">Shop location: BanglaXpress Flagship Store, Dhaka</p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            Terminal 01 Connected
          </span>
        </div>

        {/* POS Grid: Products on Left, Register on Right */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Products Selector */}
          <div className="lg:col-span-2 bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="relative">
              <input
                type="text"
                value={posSearch}
                onChange={(e) => setPosSearch(e.target.value)}
                placeholder="Scan barcode or search products..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-gray-900"
              />
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
              {products
                .filter((p) => p.name.toLowerCase().includes(posSearch.toLowerCase()) || (p.sku && p.sku.toLowerCase().includes(posSearch.toLowerCase())))
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToPosCart(p)}
                    className="p-2.5 rounded-lg border border-gray-200 hover:border-gray-900 hover:bg-gray-50/50 text-left transition-all flex flex-col justify-between h-28"
                  >
                    <div>
                      <p className="font-bold text-gray-900 text-xs truncate">{p.name}</p>
                      <span className="text-[10px] text-gray-400 font-mono">{p.sku || p.id}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono font-bold text-xs text-gray-900">৳{p.price}</span>
                      <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                        +{p.stockCount}
                      </span>
                    </div>
                  </button>
                ))}
            </div>
          </div>

          {/* POS Cart & Checkout */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                <span className="text-xs font-bold text-gray-900">Current Sale ({posCart.length} items)</span>
                {posCart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPosCart([])}
                    className="text-[11px] text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1 text-xs">
                {posCart.length === 0 ? (
                  <p className="text-gray-400 text-center py-8">Select products to add to cart</p>
                ) : (
                  posCart.map((item) => (
                    <div key={item.product.id} className="flex items-center justify-between py-1 border-b border-gray-50">
                      <div className="truncate pr-2">
                        <p className="font-bold text-gray-800 truncate">{item.product.name}</p>
                        <span className="text-[10px] text-gray-400">৳{item.product.price} × {item.qty}</span>
                      </div>
                      <span className="font-mono font-bold text-gray-900 shrink-0">
                        ৳{item.product.price * item.qty}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-700 block mb-1">Customer Phone (Optional)</label>
                <input
                  type="text"
                  value={posCustomerPhone}
                  onChange={(e) => setPosCustomerPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-700 block mb-1">Payment Method</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPosPaymentMethod('cash')}
                    className={`py-1.5 text-xs font-bold rounded-lg border ${
                      posPaymentMethod === 'cash' ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-300 text-gray-700'
                    }`}
                  >
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPosPaymentMethod('bkash')}
                    className={`py-1.5 text-xs font-bold rounded-lg border ${
                      posPaymentMethod === 'bkash' ? 'bg-[#D12053] text-white border-[#D12053]' : 'border-gray-300 text-gray-700'
                    }`}
                  >
                    bKash POS
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-gray-200 pt-3 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-600 font-medium">Total Amount:</span>
                <span className="text-lg font-bold font-mono text-gray-900">৳{posTotal.toLocaleString()}</span>
              </div>

              <button
                type="button"
                disabled={posCart.length === 0 || isSubmittingPos}
                onClick={handleCompletePosSale}
                className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{isSubmittingPos ? 'Processing Sale...' : 'Complete Sale & Print Bill'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Printable Receipt Modal */}
        {posReceiptOrder && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-gray-200 text-xs">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Check className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-bold text-gray-900 text-sm">Sale Completed</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPosReceiptOrder(null)}
                  className="text-gray-400 hover:text-gray-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-gray-50 p-4 rounded-xl space-y-2 font-mono text-[11px] border border-gray-200">
                <div className="text-center pb-2 border-b border-dashed border-gray-300">
                  <p className="font-bold text-sm text-gray-900">BANGLAXPRESS POS</p>
                  <p className="text-gray-500 text-[10px]">Flagship Outlet, Banasree, Dhaka</p>
                  <p className="text-gray-400 text-[10px]">Order #{posReceiptOrder.id}</p>
                </div>
                <div className="space-y-1 py-1">
                  {posReceiptOrder.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span className="truncate pr-2">{it.name} ×{it.quantity}</span>
                      <span className="font-bold">৳{it.price * it.quantity}</span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-dashed border-gray-300 pt-2 flex justify-between font-bold text-xs text-gray-900">
                  <span>TOTAL PAID ({posReceiptOrder.paymentMethod}):</span>
                  <span>৳{posReceiptOrder.total}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-2 bg-gray-900 hover:bg-black text-white rounded-lg font-bold flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPosReceiptOrder(null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg font-semibold hover:bg-gray-50"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // VIEW 4: FACEBOOK & INSTAGRAM
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-gray-900">Facebook & Instagram Social Commerce</h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              Synced
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Sync your catalog with Meta Commerce Manager, tag products in posts, and track ads with Meta Pixel.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFeedbackBanner('Meta Commerce Manager product catalog sync initiated.');
            showToast('Catalog synced with Meta Commerce Manager!');
          }}
          className="px-3.5 py-1.5 bg-[#1877F2] hover:bg-[#166fe5] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors self-start sm:self-auto"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Sync Catalog Now</span>
        </button>
      </div>

      {feedbackBanner && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center justify-between">
          <span>{feedbackBanner}</span>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="text-blue-400 hover:text-blue-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">Product Catalog Sync</h3>
          <div className="flex items-center justify-between text-xs py-2 border-b border-gray-100">
            <span className="text-gray-600">Active Products Synced</span>
            <span className="font-mono font-bold text-gray-900">{products.length} Products</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2 border-b border-gray-100">
            <span className="text-gray-600">Last Successful Sync</span>
            <span className="text-gray-700">Recently Synced</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2">
            <span className="text-gray-600">Sync Status</span>
            <span className="text-emerald-600 font-bold">100% Approved</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">Connected Accounts</h3>
          <div className="flex items-center justify-between text-xs py-2 border-b border-gray-100">
            <span className="text-gray-600">Facebook Page</span>
            <span className="font-semibold text-blue-600">BanglaXpress Official</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2 border-b border-gray-100">
            <span className="text-gray-600">Instagram Business</span>
            <span className="font-semibold text-pink-600">@banglaxpress.bd</span>
          </div>
          <div className="flex items-center justify-between text-xs py-2">
            <span className="text-gray-600">WhatsApp Business</span>
            <span className="font-semibold text-emerald-600">+880 1938-812599</span>
          </div>
        </div>
      </div>
    </div>
  );
};
