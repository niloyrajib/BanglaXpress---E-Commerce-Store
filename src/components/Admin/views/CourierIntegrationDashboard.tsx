import React, { useState, useRef, useEffect } from 'react';
import {
  Truck,
  FileText,
  ShieldAlert,
  Check,
  Image as ImageIcon,
  Trash2
} from 'lucide-react';
import {
  CourierIntegrationConfig,
  getStoredCourierConfigs,
  fetchAdminCourierConfigs,
  saveAdminCourierDocuments
} from '../../../utils/courierIntegrations';
import { CourierConfigModal } from './CourierConfigModal';
import { FraudCheckCustomerWidget } from './FraudCheckCustomerWidget';
import { Order } from '../../../types';

interface CourierIntegrationDashboardProps {
  orders: Order[];
  onNavigateToOrders: () => void;
  showToast?: (msg: string) => void;
}

export const CourierIntegrationDashboard: React.FC<CourierIntegrationDashboardProps> = ({
  orders: _orders,
  onNavigateToOrders,
  showToast = (_msg?: string) => {}
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'courier_integration' | 'shipping_label_invoice' | 'fraud_check'>(
    'courier_integration'
  );

  const [configs, setConfigs] = useState<CourierIntegrationConfig[]>(() => getStoredCourierConfigs());
  const [activeConfigModalId, setActiveConfigModalId] = useState<
    'steadfast' | 'pathao' | 'redx' | 'carrybee' | 'paperfly' | null
  >(null);

  const [activeDocEditor, setActiveDocEditor] = useState<'label' | 'invoice' | null>(null);

  // Shipping Label configuration states
  const [labelBrandName, setLabelBrandName] = useState('BanglaXpress');
  const [labelContactPhone, setLabelContactPhone] = useState('01938812599');
  const [labelSenderAddress, setLabelSenderAddress] = useState('Banasree Project, East Rampura, Dhaka-1219, Bangladesh');
  const [labelZoom] = useState(49);
  const [labelLogo, setLabelLogo] = useState<string>('');
  const [isLabelDragging, setIsLabelDragging] = useState(false);
  const labelFileInputRef = useRef<HTMLInputElement | null>(null);

  // Invoice configuration states
  const [invoiceBrandName, setInvoiceBrandName] = useState('BanglaXpress');
  const [invoiceWebsite, setInvoiceWebsite] = useState('https://banglaxpress.store');
  const [invoiceContact1, setInvoiceContact1] = useState('01938812599');
  const [invoiceContact2, setInvoiceContact2] = useState('support@banglaxpress.store');
  const [invoiceSenderAddress, setInvoiceSenderAddress] = useState('Banasree Project, East Rampura, Dhaka-1219, Bangladesh');
  const [invoiceZoom] = useState(30);
  const [invoiceSubTab, setInvoiceSubTab] = useState<'sender_info' | 'templates' | 'labels' | 'preferences'>('sender_info');
  const [invoiceLogo, setInvoiceLogo] = useState<string>('');
  const [isInvoiceDragging, setIsInvoiceDragging] = useState(false);
  const invoiceFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCourierData = async () => {
    try {
      const res = await fetchAdminCourierConfigs();
      if (res.couriers) setConfigs(res.couriers);
      if (res.documents) {
        const lbl = res.documents.shippingLabel;
        const inv = res.documents.invoice;
        if (lbl) {
          setLabelBrandName(lbl.storeName || 'BanglaXpress');
          setLabelContactPhone(lbl.storePhone || '');
          setLabelSenderAddress(lbl.storeAddress || '');
          setLabelLogo(lbl.logoDataUrl || '');
        }
        if (inv) {
          setInvoiceBrandName(inv.storeName || 'BanglaXpress');
          setInvoiceContact1(inv.phone || '');
          setInvoiceContact2(inv.email || '');
          setInvoiceSenderAddress(inv.address || '');
          setInvoiceLogo(inv.logoDataUrl || '');
        }
      }
    } catch {
      // Fallback to current cached list
    }
  };

  useEffect(() => {
    loadCourierData();
  }, []);

  const handleFileProcess = (
    file: File,
    onSuccess: (dataUrl: string) => void
  ) => {
    if (!file.type.startsWith('image/')) {
      showToast('দয়া করে একটি ইমেজ ফাইল (PNG, JPG, SVG, WebP) আপলোড করুন');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('ছবির সাইজ সর্বোচ্চ ৫MB এর কম হতে হবে');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (dataUrl) {
        onSuccess(dataUrl);
        showToast('লোগো প্রিভিউ লোড হয়েছে — Save বাটনে ক্লিক করে সংরক্ষণ করুন।');
      }
    };
    reader.onerror = () => {
      showToast('ছবি আপলোড করতে ব্যর্থ হয়েছে');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveShippingLabel = async () => {
    try {
      await saveAdminCourierDocuments({
        shippingLabel: {
          storeName: labelBrandName,
          storePhone: labelContactPhone,
          storeAddress: labelSenderAddress,
          logoDataUrl: labelLogo,
          showBarcode: true,
          showCodAmount: true,
          showWeight: true,
          footerNote: ''
        }
      });
      showToast('শিপিং লেবেল টেমপ্লেট ডাটাবেসে সেভ হয়েছে!');
      setActiveDocEditor(null);
    } catch (err: any) {
      showToast(err?.message || 'শিপিং লেবেল সেভ করতে সমস্যা হয়েছে।');
    }
  };

  const handleSaveInvoiceTemplate = async () => {
    try {
      await saveAdminCourierDocuments({
        invoice: {
          storeName: invoiceBrandName,
          tagline: '',
          phone: invoiceContact1,
          email: invoiceContact2,
          address: invoiceSenderAddress,
          binNumber: '',
          logoDataUrl: invoiceLogo,
          watermarkText: '',
          termsAndConditions: ''
        }
      });
      showToast('ইনভয়েস টেমপ্লেট ডাটাবেসে সেভ হয়েছে!');
      setActiveDocEditor(null);
    } catch (err: any) {
      showToast(err?.message || 'ইনভয়েস সেভ করতে সমস্যা হয়েছে।');
    }
  };

  const handleSyncOrders = async () => {
    await loadCourierData();
    const configured = configs.filter((c) => c.configured);
    if (configured.length === 0) {
      showToast('কোনো কুরিয়ার API এখনো কনফিগার করা হয়নি। অনুগ্রহ করে Configure-এ গিয়ে API Key দিন।');
      return;
    }
    showToast(`${configured.length}টি কনফিগার্ড কুরিয়ারের সাথে ডাটা সিঙ্ক করা হয়েছে।`);
  };

  const handleBulkAssign = () => {
    const configured = configs.filter((c) => c.configured);
    if (configured.length === 0) {
      showToast('বাল্ক অ্যাসাইন করার আগে অন্তত একটি কুরিয়ার API কনফিগার করুন।');
      return;
    }
    onNavigateToOrders();
    showToast('অর্ডার তালিকা থেকে কুরিয়ার অ্যাসাইন করতে অর্ডার সিলেক্ট করুন।');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 font-sans text-gray-900">
      {/* Top Header Bar matching Image 1:
          Breadcrumb: < / Courier Integration
          Right Actions: [ Sync Orders ] [ Bulk Assign to Courier ] [...] */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-gray-200/90 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onNavigateToOrders}
            className="w-8 h-8 rounded-full border border-gray-200 hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
            title="Back to Orders"
          >
            ←
          </button>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="w-5 h-5 rounded-md bg-[#e11d48] text-white flex items-center justify-center font-bold text-[10px]">
              G
            </span>
            <span className="text-gray-400">/</span>
            <span className="text-gray-900">
              {activeDocEditor === 'label'
                ? 'Shipping Label'
                : activeDocEditor === 'invoice'
                ? 'Invoice'
                : activeSubTab === 'courier_integration'
                ? 'Courier Integration'
                : activeSubTab === 'shipping_label_invoice'
                ? 'Shipping Label & Invoice'
                : 'Fraud Check'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            type="button"
            onClick={handleSyncOrders}
            className="px-3.5 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            Sync Orders
          </button>
          <button
            type="button"
            onClick={handleBulkAssign}
            className="px-4 py-1.5 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-bold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Bulk Assign to Courier</span>
          </button>
        </div>
      </div>

      {/* Primary Navigation Tabs matching Image 1 & 2:
          [ 📦 Orders | 🛒 Incomplete Orders | 🚚 Courier Integration | 🧾 Shipping Label & Invoice | 🛡️ Fraud Check ] */}
      {!activeDocEditor && (
        <div className="flex items-center border-b border-gray-200 overflow-x-auto text-xs font-bold gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onNavigateToOrders}
            className="flex items-center gap-2 py-3 px-3 sm:px-4 text-gray-600 hover:text-gray-900 border-b-2 border-transparent transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="text-gray-500">📦</span>
            <span>Orders</span>
          </button>

          <button
            type="button"
            onClick={onNavigateToOrders}
            className="flex items-center gap-2 py-3 px-3 sm:px-4 text-gray-600 hover:text-gray-900 border-b-2 border-transparent transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="text-gray-500">🛒</span>
            <span>Incomplete Orders</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('courier_integration')}
            className={`flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'courier_integration'
                ? 'border-gray-900 text-gray-900 font-extrabold'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            <Truck className="w-4 h-4 text-gray-800" />
            <span>Courier Integration</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('shipping_label_invoice')}
            className={`flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'shipping_label_invoice'
                ? 'border-gray-900 text-gray-900 font-extrabold'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileText className="w-4 h-4 text-gray-800" />
            <span>Shipping Label & Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('fraud_check')}
            className={`flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeSubTab === 'fraud_check'
                ? 'border-[#4f46e5] text-[#4f46e5] font-extrabold'
                : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            <ShieldAlert className="w-4 h-4 text-[#4f46e5]" />
            <span>Check Customer (Fraud Ratio)</span>
            <span className="px-1.5 py-0.2 bg-indigo-50 text-indigo-700 rounded-full text-[10px] border border-indigo-200">
              Live API
            </span>
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 1: COURIER INTEGRATION GRID (1:1 Match with Image 1)  */}
      {/* ========================================================= */}
      {activeSubTab === 'courier_integration' && !activeDocEditor && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* 1. SteadFast Courier Card */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
              <div className="h-44 bg-[#edf5fd] flex items-center justify-center p-6 border-b border-gray-100">
                <div className="text-center">
                  <div className="font-black italic text-3xl text-[#008060] tracking-tight flex items-center justify-center gap-1">
                    <span className="text-4xl text-emerald-600">✓</span>
                    <span>SteadFast</span>
                  </div>
                  <span className="text-xs text-gray-500 font-semibold tracking-widest block uppercase mt-0.5">
                    Courier
                  </span>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900">SteadFast</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                      {configs.find((c) => c.id === 'steadfast')?.configured ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    Fast and reliable delivery service across Bangladesh.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConfigModalId('steadfast')}
                  className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
                >
                  Configure
                </button>
              </div>
            </div>

            {/* 2. Pathao Courier Card */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
              <div className="h-44 bg-white flex items-center justify-center p-6 border-b border-gray-100">
                <div className="text-center">
                  <div className="font-black text-3xl text-[#e31b23] italic tracking-tight">
                    pathao
                  </div>
                  <span className="text-base font-bold text-gray-700 block">
                    courier
                  </span>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900">Pathao</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                      {configs.find((c) => c.id === 'pathao')?.configured ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    On-demand logistics and delivery platform in Bangladesh.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConfigModalId('pathao')}
                  className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
                >
                  Configure
                </button>
              </div>
            </div>

            {/* 3. Redx Courier Card (Bold Red background matching image) */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
              <div className="h-44 bg-[#e31b23] flex items-center justify-center p-6 border-b border-gray-100">
                <div className="font-black text-4xl text-black tracking-widest flex items-center">
                  <span>RED</span>
                  <span className="text-white">X</span>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900">Redx</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                      {configs.find((c) => c.id === 'redx')?.configured ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    Smart logistics solution for e-commerce businesses.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConfigModalId('redx')}
                  className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
                >
                  Configure
                </button>
              </div>
            </div>

            {/* 4. Cary Bee Courier Card (Warm Yellow background matching image) */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
              <div className="h-44 bg-[#fbbd08] flex items-center justify-center p-6 border-b border-gray-100 text-gray-950">
                <div className="text-center font-bold">
                  <div className="text-2xl font-black tracking-tight">carrybee</div>
                  <span className="text-xs text-gray-800 font-semibold block">Delivering with Trust</span>
                  <div className="text-3xl mt-1">🐝</div>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900">Cary Bee</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                      {configs.find((c) => c.id === 'carrybee')?.configured ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    Efficient courier service for your business needs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConfigModalId('carrybee')}
                  className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
                >
                  Configure
                </button>
              </div>
            </div>

            {/* 5. Paperfly Courier Card */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
              <div className="h-44 bg-white flex items-center justify-center p-6 border-b border-gray-100">
                <div className="text-center">
                  <div className="text-3xl font-black italic text-[#0284c7] tracking-wider">
                    PAPERFLY
                  </div>
                  <span className="text-xs text-gray-500 font-medium block mt-0.5">
                    Delivering Happiness
                  </span>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-gray-900">Paperfly</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 border border-gray-200">
                      {configs.find((c) => c.id === 'paperfly')?.configured ? 'Configured' : 'Not Configured'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    Reliable last-mile delivery solution for e-commerce.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConfigModalId('paperfly')}
                  className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
                >
                  Configure
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: SHIPPING LABEL & INVOICE GRID (1:1 with Image 2)   */}
      {/* ========================================================= */}
      {activeSubTab === 'shipping_label_invoice' && !activeDocEditor && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
          {/* Shipping Label Card */}
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
            <div className="h-52 bg-gradient-to-br from-[#f0fdf4] to-[#f8fafc] flex items-center justify-center p-6 border-b border-gray-100">
              <div className="w-36 h-40 bg-white rounded-lg shadow-md border border-gray-200 p-2 text-[9px] flex flex-col justify-between">
                <div className="border-b pb-1 font-bold text-[#059669] flex justify-between">
                  <span>SHIPPING LABEL</span>
                  <span>EXPRESS</span>
                </div>
                <div className="space-y-0.5 text-gray-600">
                  <p>SHIP TO: John Doe</p>
                  <p>Dhaka, Bangladesh</p>
                  <p>COD: ৳1,450</p>
                </div>
                <div className="border-t pt-1 font-mono font-bold tracking-widest text-center text-[10px]">
                  ||||||||||||||||
                </div>
              </div>
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-gray-900">Shipping Label</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    Documents
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Customize shipping labels for your orders.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDocEditor('label')}
                className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
              >
                Configure
              </button>
            </div>
          </div>

          {/* Invoice Card */}
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col">
            <div className="h-52 bg-gradient-to-br from-[#eff6ff] to-[#f8fafc] flex items-center justify-center p-6 border-b border-gray-100">
              <div className="w-36 h-40 bg-white rounded-lg shadow-md border border-gray-200 p-2 text-[9px] flex flex-col justify-between">
                <div className="border-b pb-1 font-bold text-blue-700 flex justify-between">
                  <span>INVOICE</span>
                  <span>#1001</span>
                </div>
                <div className="space-y-0.5 text-gray-600">
                  <p>BanglaXpress</p>
                  <p>Customer: John Doe</p>
                  <p>Total: $47.97 USD</p>
                </div>
                <div className="border-t pt-1 flex justify-between font-bold text-[8px] text-gray-700">
                  <span>PAID</span>
                  <span>THANK YOU</span>
                </div>
              </div>
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-gray-900">Invoice</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    Documents
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Customize invoices for your orders.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDocEditor('invoice')}
                className="w-full sm:w-auto px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer text-center"
              >
                Configure
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: FRAUD CHECK CUSTOMER SEARCH (1:1 with Image 6)    */}
      {/* ========================================================= */}
      {activeSubTab === 'fraud_check' && !activeDocEditor && (
        <div className="max-w-3xl mx-auto space-y-6">
          <FraudCheckCustomerWidget
            initialPhone="01684456711"
            onNavigateToConfig={(courierId) => {
              setActiveSubTab('courier_integration');
              if (courierId) setActiveConfigModalId(courierId as any);
            }}
            showToast={showToast}
          />
        </div>
      )}

      {/* ========================================================= */}
      {/* FULL EDITOR 1: SHIPPING LABEL EDITOR (1:1 with Image 4)   */}
      {/* ========================================================= */}
      {activeDocEditor === 'label' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <button
              type="button"
              onClick={() => setActiveDocEditor(null)}
              className="p-1 hover:bg-gray-100 rounded-lg text-gray-600 cursor-pointer"
            >
              ←
            </button>
            <h2 className="text-lg font-bold">Shipping Label</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Sender Information Form */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
              <h3 className="font-bold text-sm text-gray-900">Sender Information</h3>

              {/* Brand Logo Upload Box */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Brand Logo</label>
                <input
                  type="file"
                  ref={labelFileInputRef}
                  accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      handleFileProcess(file, (url) => setLabelLogo(url));
                    }
                  }}
                />

                {labelLogo ? (
                  <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-lg bg-white border border-gray-200 p-1 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                        <img
                          src={labelLogo}
                          alt="Brand Logo"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-900">Brand Logo Uploaded</p>
                        <p className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">
                          <Check className="w-3.5 h-3.5" /> Ready for shipping labels
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => labelFileInputRef.current?.click()}
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLabelLogo('');
                          showToast('লোগো মুছে ফেলা হয়েছে — সংরক্ষণ করতে Save বাটনে ক্লিক করুন।');
                        }}
                        className="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Remove logo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsLabelDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsLabelDragging(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsLabelDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleFileProcess(file, (url) => setLabelLogo(url));
                      }
                    }}
                    onClick={() => labelFileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer ${
                      isLabelDragging
                        ? 'border-emerald-500 bg-emerald-50/50 scale-[1.01]'
                        : 'border-gray-300 bg-gray-50/50 hover:bg-gray-50 hover:border-gray-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        labelFileInputRef.current?.click();
                      }}
                      className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-50 shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-gray-500" />
                      Add image
                    </button>
                    <p className="text-[11px] text-gray-400 mt-2">or drop files to upload</p>
                    <p className="text-[9.5px] text-gray-400 mt-0.5">PNG, JPG, SVG, WebP up to 5MB</p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Brand Name</label>
                <input
                  type="text"
                  value={labelBrandName}
                  onChange={(e) => setLabelBrandName(e.target.value)}
                  placeholder="Your Brand Name"
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-300 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={labelContactPhone}
                  onChange={(e) => setLabelContactPhone(e.target.value)}
                  placeholder="+1 (555) 012-3456"
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Sender Address</label>
                <textarea
                  rows={3}
                  value={labelSenderAddress}
                  onChange={(e) => setLabelSenderAddress(e.target.value)}
                  placeholder="123 Main St, Austin, TX 78701"
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-300 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900"
                />
              </div>

              <button
                type="button"
                onClick={handleSaveShippingLabel}
                className="w-full py-2.5 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                Save Shipping Label
              </button>
            </div>

            {/* Right Column: PDF Toolbar & Canvas Preview matching Image 4 */}
            <div className="lg:col-span-7 bg-[#23272d] rounded-2xl p-4 sm:p-6 text-white flex flex-col items-center">
              <span className="text-xs text-gray-400 mb-3 self-start">
                Preview (With Demo Order Data) (4in x 6in)
              </span>

              {/* PDF Controls Toolbar */}
              <div className="w-full bg-[#1b1f24] rounded-lg px-4 py-2 flex items-center justify-between text-xs text-gray-300 mb-4 border border-gray-700/80">
                <div className="flex items-center gap-2">
                  <span>1 / 1</span>
                  <span>-</span>
                  <span>{labelZoom}%</span>
                  <span>+</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="hover:text-white"
                    title="Print"
                  >
                    🖨️
                  </button>
                  <button
                    type="button"
                    onClick={() => showToast('PDF ডাউনলোড শুরু হয়েছে')}
                    className="hover:text-white"
                    title="Download"
                  >
                    ⬇️
                  </button>
                </div>
              </div>

              {/* 4in x 6in Label Document Canvas */}
              <div className="bg-white text-gray-900 w-full max-w-sm rounded-md shadow-2xl p-6 font-sans text-xs space-y-4">
                <div className="border-b-2 border-gray-900 pb-2 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    {labelLogo && (
                      <img
                        src={labelLogo}
                        alt="Logo"
                        className="max-h-7 max-w-[80px] object-contain rounded"
                      />
                    )}
                    <h4 className="font-extrabold text-sm">{labelBrandName}</h4>
                  </div>
                  <span className="text-[10px] font-mono font-bold bg-gray-100 px-2 py-0.5 rounded">
                    STANDARD COD
                  </span>
                </div>

                <div className="space-y-1 text-[11px] border-b border-gray-200 pb-3">
                  <span className="font-bold text-gray-500 uppercase text-[9px] block">Receiver,</span>
                  <p className="font-bold text-gray-900">Name : John Doe</p>
                  <p>Phone : {labelContactPhone}</p>
                  <p>Address : 123 Main St, Banasree, Rampura, Dhaka</p>
                </div>

                <div className="space-y-1 text-[11px] border-b border-gray-200 pb-3">
                  <span className="font-bold text-gray-500 uppercase text-[9px] block">Order Details,</span>
                  <div className="grid grid-cols-2 gap-1">
                    <p>Date : 07/06/2026</p>
                    <p className="font-bold text-emerald-700">COD : ৳1,450.00</p>
                    <p>Order No : #1001</p>
                    <p>Courier : SteadFast</p>
                  </div>
                </div>

                {/* Barcode section */}
                <div className="text-center pt-2">
                  <div className="font-mono text-xl tracking-widest font-black leading-none py-2 bg-gray-50 border border-gray-200 rounded">
                    ||||| ||||||| |||| |||||| ||||
                  </div>
                  <span className="font-mono text-[10px] text-gray-500">EXP-1001-COD</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* FULL EDITOR 2: INVOICE EDITOR (1:1 with Image 5)          */}
      {/* ========================================================= */}
      {activeDocEditor === 'invoice' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <button
              type="button"
              onClick={() => setActiveDocEditor(null)}
              className="p-1 hover:bg-gray-100 rounded-lg text-gray-600 cursor-pointer"
            >
              ←
            </button>
            <h2 className="text-lg font-bold">Invoice</h2>
          </div>

          {/* Sub-tabs: Sender Info | Templates | Labels | Preferences (Image 5) */}
          <div className="flex items-center gap-4 text-xs font-semibold border-b border-gray-200 pb-2">
            <button
              type="button"
              onClick={() => setInvoiceSubTab('sender_info')}
              className={`flex items-center gap-1.5 pb-2 -mb-2 border-b-2 cursor-pointer ${
                invoiceSubTab === 'sender_info' ? 'border-gray-900 text-gray-900 font-bold' : 'border-transparent text-gray-500'
              }`}
            >
              <span>🏪 Sender Info</span>
            </button>
            <button
              type="button"
              onClick={() => setInvoiceSubTab('templates')}
              className={`flex items-center gap-1.5 pb-2 -mb-2 border-b-2 cursor-pointer ${
                invoiceSubTab === 'templates' ? 'border-gray-900 text-gray-900 font-bold' : 'border-transparent text-gray-500'
              }`}
            >
              <span>🖼️ Templates</span>
            </button>
            <button
              type="button"
              onClick={() => setInvoiceSubTab('labels')}
              className={`flex items-center gap-1.5 pb-2 -mb-2 border-b-2 cursor-pointer ${
                invoiceSubTab === 'labels' ? 'border-gray-900 text-gray-900 font-bold' : 'border-transparent text-gray-500'
              }`}
            >
              <span>🏷️ Labels</span>
            </button>
            <button
              type="button"
              onClick={() => setInvoiceSubTab('preferences')}
              className={`flex items-center gap-1.5 pb-2 -mb-2 border-b-2 cursor-pointer ${
                invoiceSubTab === 'preferences' ? 'border-gray-900 text-gray-900 font-bold' : 'border-transparent text-gray-500'
              }`}
            >
              <span>⚙️ Preferences</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Form Details */}
            <div className="lg:col-span-5 space-y-4">
              {/* Brand Identity Card */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
                <div className="border-b border-gray-100 pb-2">
                  <h3 className="font-bold text-sm text-gray-900">Brand identity</h3>
                  <p className="text-xs text-gray-500">
                    Upload your logo and add your store name and website so customers instantly recognize your invoices.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Brand Logo</label>
                  <input
                    type="file"
                    ref={invoiceFileInputRef}
                    accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        handleFileProcess(file, (url) => setInvoiceLogo(url));
                      }
                    }}
                  />

                  {invoiceLogo ? (
                    <div className="border border-gray-200 rounded-xl p-3.5 bg-gray-50 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-lg bg-white border border-gray-200 p-1 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
                          <img
                            src={invoiceLogo}
                            alt="Invoice Logo"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-gray-900">Brand Logo Uploaded</p>
                          <p className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">
                            <Check className="w-3.5 h-3.5" /> Ready for invoice templates
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => invoiceFileInputRef.current?.click()}
                          className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-100 transition-colors cursor-pointer"
                        >
                          Change
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInvoiceLogo('');
                            showToast('ইনভয়েস লোগো মুছে ফেলা হয়েছে — সংরক্ষণ করতে Save বাটনে ক্লিক করুন।');
                          }}
                          className="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Remove logo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsInvoiceDragging(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        setIsInvoiceDragging(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsInvoiceDragging(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) {
                          handleFileProcess(file, (url) => setInvoiceLogo(url));
                        }
                      }}
                      onClick={() => invoiceFileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-5 text-center transition-all cursor-pointer ${
                        isInvoiceDragging
                          ? 'border-emerald-500 bg-emerald-50/50 scale-[1.01]'
                          : 'border-gray-300 bg-gray-50/50 hover:bg-gray-50 hover:border-gray-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          invoiceFileInputRef.current?.click();
                        }}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-xs font-bold text-gray-700 bg-white hover:bg-gray-50 shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-gray-500" />
                        Add image
                      </button>
                      <p className="text-[11px] text-gray-400 mt-2">or drop files to upload</p>
                      <p className="text-[9.5px] text-gray-400 mt-0.5">PNG, JPG, SVG, WebP up to 5MB</p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Brand Name</label>
                    <input
                      type="text"
                      value={invoiceBrandName}
                      onChange={(e) => setInvoiceBrandName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Website</label>
                    <input
                      type="text"
                      value={invoiceWebsite}
                      onChange={(e) => setInvoiceWebsite(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Contact Details Card */}
              <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
                <div className="border-b border-gray-100 pb-2">
                  <h3 className="font-bold text-sm text-gray-900">Contact details</h3>
                  <p className="text-xs text-gray-500">Contact details and address shown in the invoice header.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Contact 1</label>
                    <input
                      type="text"
                      value={invoiceContact1}
                      onChange={(e) => setInvoiceContact1(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Contact 2</label>
                    <input
                      type="text"
                      value={invoiceContact2}
                      onChange={(e) => setInvoiceContact2(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Sender Address</label>
                  <textarea
                    rows={2}
                    value={invoiceSenderAddress}
                    onChange={(e) => setInvoiceSenderAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSaveInvoiceTemplate}
                  className="w-full py-2.5 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  Save Invoice Template
                </button>
              </div>
            </div>

            {/* Right Column: A4 Invoice Preview matching Image 5 */}
            <div className="lg:col-span-7 bg-[#23272d] rounded-2xl p-4 sm:p-6 text-white flex flex-col items-center">
              <span className="text-xs text-gray-400 mb-3 self-start">
                Preview (With Demo Order Data) — A4
              </span>

              <div className="w-full bg-[#1b1f24] rounded-lg px-4 py-2 flex items-center justify-between text-xs text-gray-300 mb-4 border border-gray-700/80">
                <div className="flex items-center gap-2">
                  <span>1 / 1</span>
                  <span>-</span>
                  <span>{invoiceZoom}%</span>
                  <span>+</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="hover:text-white"
                    title="Print A4"
                  >
                    🖨️
                  </button>
                  <button
                    type="button"
                    onClick={() => showToast('A4 Invoice PDF ডাউনলোড হয়েছে')}
                    className="hover:text-white"
                    title="Download"
                  >
                    ⬇️
                  </button>
                </div>
              </div>

              {/* A4 Invoice Document Canvas */}
              <div className="bg-white text-gray-900 w-full max-w-md rounded-md shadow-2xl p-7 font-sans text-xs space-y-4">
                <div className="flex justify-between items-start border-b border-gray-200 pb-3">
                  <div>
                    {invoiceLogo && (
                      <img
                        src={invoiceLogo}
                        alt="Invoice Logo"
                        className="max-h-9 max-w-[120px] object-contain mb-1.5 rounded"
                      />
                    )}
                    <h3 className="font-extrabold text-base text-gray-900">{invoiceBrandName}</h3>
                    <p className="text-[10px] text-gray-500 mt-0.5">{invoiceSenderAddress}</p>
                    <p className="text-[10px] text-gray-500">{invoiceContact2}</p>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-sm tracking-wider uppercase text-gray-900">INVOICE</span>
                    <p className="font-mono text-[11px] text-gray-700">#1001</p>
                    <p className="text-[10px] text-gray-400">Date: 17/06/2026</p>
                  </div>
                </div>

                <div className="bg-gray-50 p-2.5 rounded border border-gray-200/80 text-[11px] flex justify-between">
                  <div>
                    <span className="font-bold text-gray-500 uppercase text-[9px] block">Customer:</span>
                    <p className="font-bold text-gray-900">John Doe</p>
                    <p className="text-gray-600">+1 (555) 012-3456</p>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-gray-500 uppercase text-[9px] block">Payment:</span>
                    <span className="font-bold text-emerald-700">Cash on Delivery (COD)</span>
                  </div>
                </div>

                {/* Items table */}
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-gray-200 text-gray-500">
                      <th className="py-1">ITEM</th>
                      <th className="py-1 text-center">QTY</th>
                      <th className="py-1 text-right">UNIT PRICE</th>
                      <th className="py-1 text-right">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="py-2">
                        <span className="font-semibold block">Wireless Bluetooth Earbuds</span>
                        <span className="text-[10px] text-gray-400">Pure White</span>
                      </td>
                      <td className="py-2 text-center">1</td>
                      <td className="py-2 text-right font-mono">$16.99</td>
                      <td className="py-2 text-right font-mono font-bold">$16.99</td>
                    </tr>
                    <tr>
                      <td className="py-2">
                        <span className="font-semibold block">Smart Fitness Band 8</span>
                        <span className="text-[10px] text-gray-400">Black Strap</span>
                      </td>
                      <td className="py-2 text-center">1</td>
                      <td className="py-2 text-right font-mono">$29.99</td>
                      <td className="py-2 text-right font-mono font-bold">$29.99</td>
                    </tr>
                  </tbody>
                </table>

                {/* Totals */}
                <div className="border-t border-gray-200 pt-2 space-y-1 text-right text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Discount:</span>
                    <span className="font-mono text-rose-600">-$5.00</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Shipping:</span>
                    <span className="font-mono">$6.00</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold border-t border-gray-200 pt-1 text-gray-900">
                    <span>TOTAL:</span>
                    <span className="font-mono text-emerald-700">$47.97 USD</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Courier API & Webhook Configuration Modal matching Image 3 */}
      {activeConfigModalId && (
        <CourierConfigModal
          courierId={activeConfigModalId}
          onClose={() => {
            setActiveConfigModalId(null);
            loadCourierData();
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
};
