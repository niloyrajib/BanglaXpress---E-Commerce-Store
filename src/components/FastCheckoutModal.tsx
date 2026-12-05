import React, { useState, useEffect, useRef } from 'react';
import { X, ShieldCheck, Truck, CheckCircle, CreditCard, Banknote, AlertCircle, Phone, MapPin, User, FileText, Check, ArrowLeft, Info, Store, Tag, Mail, Layers } from 'lucide-react';
import confetti from 'canvas-confetti';
import { CartItem, Coupon, Order, PaymentMethod, CustomPaymentGateway, VendorPaymentConfig } from '../types';
import { STORE_SETTINGS, VALID_COUPONS } from '../data/storeConfig';
import {
  getPaymentConfigForVendor,
  VENDOR_PAYMENT_RULES_EVENT
} from '../utils/vendorPayments';
import {
  recordAbandonedCheckout,
  markCartAsRecovered
} from '../utils/abandonedCartManager';
import {
  getStoredIntegrationApps,
  APPS_SETTINGS_UPDATED_EVENT,
  AppIntegrationSetting
} from '../utils/appIntegrations';
import { TRANSLATIONS, getProductTitle } from '../utils/translations';
import { calculateCartBulkPricing } from '../utils/bulkPricing';
import {
  getPrimaryProductImage,
  handleImgErrorWithFallbacks,
  resolveProductImageCandidates
} from '../utils/imageFallback';
import { getDisplayNameForColor } from '../utils/colorUtils';
import {
  detectDistrictAndZone,
  isValidBD11DigitMobile,
  normalizeBDPhoneTo11Digit,
  validateDeliveryZoneConsistency
} from '../utils/deliveryZone';
import { addCustomerAddress, initiateZiniPayCheckout } from '../utils/customerApi';
import type { CustomerAddress, CustomerPortalSnapshot, CustomerPublicProfile } from '../types/customer';

interface FastCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  directProduct?: {
    product: any;
    quantity: number;
    color?: string;
    size?: string;
  } | null;
  appliedCoupon: Coupon | null;
  coupons?: Coupon[];
  lang?: 'en' | 'bn';
  customerSnapshot?: CustomerPortalSnapshot | null;
  onRequestLogin?: () => void;
  onSavedAddressCreated?: (snapshot: CustomerPortalSnapshot) => void;
  onSessionExpired?: () => void;
  onOrderCompleted: (
    order: Order
  ) => Promise<{ order: Order; orderPaymentToken?: string } | Order | void> | void;
}

export const FastCheckoutModal: React.FC<FastCheckoutModalProps> = ({
  isOpen,
  onClose,
  cartItems,
  directProduct,
  appliedCoupon: initialCoupon,
  coupons = VALID_COUPONS,
  lang = 'bn',
  customerSnapshot,
  onRequestLogin,
  onSavedAddressCreated,
  onSessionExpired,
  onOrderCompleted
}) => {
  const t = TRANSLATIONS[lang];

  // Coupon state in checkout
  const [currentCoupon, setCurrentCoupon] = useState<Coupon | null>(initialCoupon);
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');

  useEffect(() => {
    setCurrentCoupon(initialCoupon);
  }, [initialCoupon]);

  // Checkout Items: either direct 1-click product or cart items
  const itemsToCheckout = directProduct
    ? [
        {
          id: 'direct-item',
          product: directProduct.product,
          quantity: directProduct.quantity,
          selectedColor: directProduct.color,
          selectedSize: directProduct.size
        }
      ]
    : cartItems;

  const bulkPricing = calculateCartBulkPricing(itemsToCheckout);
  const rawSubtotal = bulkPricing.rawSubtotal;
  const totalBulkSavings = bulkPricing.totalBulkSavings;
  const subtotal = bulkPricing.discountedSubtotal;

  const primaryItem = itemsToCheckout[0];
  const currentVendor =
    directProduct?.product?.vendor ||
    directProduct?.product?.brand ||
    primaryItem?.product?.vendor ||
    primaryItem?.product?.brand ||
    'BanglaXpress';

  const productOverride = directProduct?.product
    ? {
        allowedPaymentMethods: directProduct.product.allowedPaymentMethods,
        vendorPaymentNote: directProduct.product.vendorPaymentNote,
        requireAdvancePayment: directProduct.product.requireAdvancePayment,
        advanceAmount: directProduct.product.advanceAmount
      }
    : primaryItem?.product
    ? {
        allowedPaymentMethods: primaryItem.product.allowedPaymentMethods,
        vendorPaymentNote: primaryItem.product.vendorPaymentNote,
        requireAdvancePayment: primaryItem.product.requireAdvancePayment,
        advanceAmount: primaryItem.product.advanceAmount
      }
    : undefined;

  const [vendorConfig, setVendorConfig] = useState<VendorPaymentConfig>(() =>
    getPaymentConfigForVendor(currentVendor, productOverride)
  );

  useEffect(() => {
    const updateConfig = () => {
      setVendorConfig(getPaymentConfigForVendor(currentVendor, productOverride));
    };
    updateConfig();
    window.addEventListener(VENDOR_PAYMENT_RULES_EVENT, updateConfig);
    return () => window.removeEventListener(VENDOR_PAYMENT_RULES_EVENT, updateConfig);
  }, [currentVendor, directProduct, cartItems]);

  // Form states
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [cityDivision, setCityDivision] = useState<'Inside Dhaka' | 'Dhaka Suburbs' | 'Outside Dhaka'>('Inside Dhaka');
  const [district, setDistrict] = useState('Dhaka');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    (vendorConfig.defaultPaymentMethod as PaymentMethod) || 'cod'
  );
  const [trxId, setTrxId] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Authenticated address book & duplicate-submission controls
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [showAddressSelector, setShowAddressSelector] = useState(false);
  const [saveNewAddress, setSaveNewAddress] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string>(() =>
    `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const prevCustomerIdRef = useRef<string | null>(null);
  const hydratedForOpenRef = useRef<boolean>(false);
  const submitLockRef = useRef<boolean>(false);

  const savedAddresses = customerSnapshot?.addresses || [];

  const applySavedAddressToForm = (
    addr: CustomerAddress,
    cust: CustomerPublicProfile
  ) => {
    setSelectedAddressId(addr.id);
    setCustomerName(addr.fullName || cust.fullName || '');
    setCustomerEmail(cust.email || '');
    setPhone(normalizeBDPhoneTo11Digit(addr.phone || cust.mobileLocal || cust.mobile || ''));
    setAddress(addr.address || '');
    const zoneMatch = detectDistrictAndZone({
      district: addr.district,
      city: addr.city,
      division: addr.division,
      address: addr.address
    });
    setDistrict(zoneMatch.inferredDistrict || addr.district || 'Dhaka');
    setCityDivision(zoneMatch.inferredZone || 'Inside Dhaka');
    setSaveNewAddress(false);
    setErrorMsg('');
  };

  // Clear customer-specific checkout PII on logout or account switch
  useEffect(() => {
    const currentCustomerId = customerSnapshot?.customer?.id || null;
    if (prevCustomerIdRef.current && prevCustomerIdRef.current !== currentCustomerId) {
      setCustomerName('');
      setCustomerEmail('');
      setPhone('');
      setAddress('');
      setCityDivision('Inside Dhaka');
      setDistrict('Dhaka');
      setSelectedAddressId('new');
      setShowAddressSelector(false);
      setSaveNewAddress(false);
      setTrxId('');
      setErrorMsg('');
      hydratedForOpenRef.current = false;
    }
    prevCustomerIdRef.current = currentCustomerId;
  }, [customerSnapshot?.customer?.id]);

  // Reset per-open flags & generate fresh idempotency key when checkout opens/closes
  useEffect(() => {
    if (!isOpen) {
      hydratedForOpenRef.current = false;
      submitLockRef.current = false;
      setIsSubmitting(false);
      setShowAddressSelector(false);
      return;
    }
    setErrorMsg('');
    submitLockRef.current = false;
    setIsSubmitting(false);
    setClientRequestId(`req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  }, [isOpen]);

  // Auto-populate customer profile & default shipping address on open or after login during checkout
  useEffect(() => {
    if (!isOpen || !customerSnapshot?.customer) return;
    if (hydratedForOpenRef.current) return;

    const cust = customerSnapshot.customer;
    const addresses = customerSnapshot.addresses || [];
    const defaultShipping =
      addresses.find((a) => a.isDefaultShipping) || addresses[0] || null;

    if (defaultShipping) {
      applySavedAddressToForm(defaultShipping, cust);
    } else {
      setSelectedAddressId('new');
      setCustomerName(cust.fullName || '');
      setCustomerEmail(cust.email || '');
      setPhone(normalizeBDPhoneTo11Digit(cust.mobileLocal || cust.mobile || ''));
      setAddress('');
      const zoneMatch = detectDistrictAndZone({ district: cust.district });
      setDistrict(zoneMatch.inferredDistrict || cust.district || 'Dhaka');
      setCityDivision(zoneMatch.inferredZone || 'Inside Dhaka');
      setSaveNewAddress(false);
    }
    hydratedForOpenRef.current = true;
  }, [isOpen, customerSnapshot]);

  // Auto-log abandoned checkout when customer enters an email address
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = customerEmail.trim();
    // Validate basic email format
    if (trimmed.length > 5 && trimmed.includes('@') && trimmed.includes('.')) {
      const abandonedItems = itemsToCheckout.map((it) => ({
        productId: it.product.id,
        name: it.product.name,
        image: it.product.images[0],
        price: it.product.price,
        quantity: it.quantity,
        color: it.selectedColor,
        size: it.selectedSize
      }));

      recordAbandonedCheckout({
        email: trimmed,
        customerName: customerName.trim() || undefined,
        phone: phone.trim() || undefined,
        cityDivision,
        items: abandonedItems,
        subtotal
      });
    }
  }, [customerEmail, customerName, phone, cityDivision, subtotal, itemsToCheckout]);

  // Sync payment method when vendor config changes
  useEffect(() => {
    const allowed = vendorConfig.allowedPaymentMethods || ['cod', 'bkash', 'nagad'];
    if (!allowed.includes(paymentMethod) && !allowed.includes('custom')) {
      const fallback =
        vendorConfig.defaultPaymentMethod && allowed.includes(vendorConfig.defaultPaymentMethod)
          ? (vendorConfig.defaultPaymentMethod as PaymentMethod)
          : (allowed[0] as PaymentMethod) || 'cod';
      setPaymentMethod(fallback);
    }
  }, [vendorConfig]);

  // Load sanitized public store configuration & active custom payment gateways
  const [publicStoreCfg, setPublicStoreCfg] = useState<{
    deliveryInsideDhaka: number;
    deliveryDhakaSuburbs: number;
    deliveryOutsideDhaka: number;
    freeShippingThreshold: number;
    bkashEnabled: boolean;
    bkashMerchantNo: string;
    nagadEnabled: boolean;
    nagadMerchantNo: string;
    codEnabled: boolean;
    ziniPayEnabled: boolean;
    customGateways: Array<{
      id: string;
      name: string;
      type?: string;
      accountNumber?: string;
      instructions?: string;
      feePercent?: number;
      logoColor?: string;
    }>;
  }>(() => {
    try {
      const ssrCfg =
        typeof window !== 'undefined' ? window.__BX_BOOTSTRAP__?.storePublicConfig : undefined;
      if (ssrCfg && typeof ssrCfg === 'object') {
        return {
          deliveryInsideDhaka: Number(ssrCfg.deliveryInsideDhaka ?? STORE_SETTINGS.deliveryInsideDhaka),
          deliveryDhakaSuburbs: Number(ssrCfg.deliveryDhakaSuburbs ?? STORE_SETTINGS.deliveryDhakaSuburbs),
          deliveryOutsideDhaka: Number(ssrCfg.deliveryOutsideDhaka ?? STORE_SETTINGS.deliveryOutsideDhaka),
          freeShippingThreshold: Number(ssrCfg.freeShippingThreshold ?? STORE_SETTINGS.freeDeliveryThreshold),
          bkashEnabled: ssrCfg.bkashEnabled !== undefined ? Boolean(ssrCfg.bkashEnabled) : true,
          bkashMerchantNo: String(ssrCfg.bkashMerchantNo || STORE_SETTINGS.bkashNumber),
          nagadEnabled: ssrCfg.nagadEnabled !== undefined ? Boolean(ssrCfg.nagadEnabled) : true,
          nagadMerchantNo: String(ssrCfg.nagadMerchantNo || STORE_SETTINGS.nagadNumber),
          codEnabled: ssrCfg.codEnabled !== undefined ? Boolean(ssrCfg.codEnabled) : true,
          ziniPayEnabled: Boolean(ssrCfg.ziniPayEnabled),
          customGateways: Array.isArray(ssrCfg.customGateways) ? ssrCfg.customGateways : []
        };
      }
      const saved = localStorage.getItem('bx_public_store_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return {
            deliveryInsideDhaka: Number(parsed.deliveryInsideDhaka ?? STORE_SETTINGS.deliveryInsideDhaka),
            deliveryDhakaSuburbs: Number(parsed.deliveryDhakaSuburbs ?? STORE_SETTINGS.deliveryDhakaSuburbs),
            deliveryOutsideDhaka: Number(parsed.deliveryOutsideDhaka ?? STORE_SETTINGS.deliveryOutsideDhaka),
            freeShippingThreshold: Number(parsed.freeShippingThreshold ?? STORE_SETTINGS.freeDeliveryThreshold),
            bkashEnabled: parsed.bkashEnabled !== undefined ? Boolean(parsed.bkashEnabled) : true,
            bkashMerchantNo: String(parsed.bkashMerchantNo || STORE_SETTINGS.bkashNumber),
            nagadEnabled: parsed.nagadEnabled !== undefined ? Boolean(parsed.nagadEnabled) : true,
            nagadMerchantNo: String(parsed.nagadMerchantNo || STORE_SETTINGS.nagadNumber),
            codEnabled: parsed.codEnabled !== undefined ? Boolean(parsed.codEnabled) : true,
            ziniPayEnabled: Boolean(parsed.ziniPayEnabled),
            customGateways: Array.isArray(parsed.customGateways) ? parsed.customGateways : []
          };
        }
      }
    } catch {
      // ignore
    }
    return {
      deliveryInsideDhaka: STORE_SETTINGS.deliveryInsideDhaka,
      deliveryDhakaSuburbs: STORE_SETTINGS.deliveryDhakaSuburbs,
      deliveryOutsideDhaka: STORE_SETTINGS.deliveryOutsideDhaka,
      freeShippingThreshold: STORE_SETTINGS.freeDeliveryThreshold,
      bkashEnabled: true,
      bkashMerchantNo: STORE_SETTINGS.bkashNumber,
      nagadEnabled: true,
      nagadMerchantNo: STORE_SETTINGS.nagadNumber,
      codEnabled: true,
      ziniPayEnabled: false,
      customGateways: []
    };
  });

  const [customGateways, setCustomGateways] = useState<CustomPaymentGateway[]>([]);

  useEffect(() => {
    const mapPublicGateways = (list: any[]): CustomPaymentGateway[] =>
      list
        .filter((g) => g && g.enabled !== false)
        .map((g) => ({
          id: String(g.id),
          name: String(g.name || 'Custom Gateway'),
          category: g.category || g.type || 'mfs',
          provider: String(g.provider || g.name || 'Merchant'),
          description: String(g.description || g.instructions || ''),
          enabled: true,
          mode: g.sandboxMode ? 'sandbox' : 'live',
          iconBg: g.iconBg || '#2563EB',
          iconText: g.iconText || String(g.name || 'PG').slice(0, 2).toUpperCase(),
          merchantId: String(g.accountNumber || g.merchantId || ''),
          apiKey: '',
          endpointUrl: '',
          webhookUrl: '',
          currency: 'BDT (৳)',
          checkoutInstructions: String(g.instructions || g.checkoutInstructions || ''),
          createdAt: ''
        }));

    const loadFromStorageOrApi = async (fetchFresh = false) => {
      try {
        const saved = localStorage.getItem('bx_public_store_config');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            setPublicStoreCfg({
              deliveryInsideDhaka: Number(parsed.deliveryInsideDhaka ?? STORE_SETTINGS.deliveryInsideDhaka),
              deliveryDhakaSuburbs: Number(parsed.deliveryDhakaSuburbs ?? STORE_SETTINGS.deliveryDhakaSuburbs),
              deliveryOutsideDhaka: Number(parsed.deliveryOutsideDhaka ?? STORE_SETTINGS.deliveryOutsideDhaka),
              freeShippingThreshold: Number(parsed.freeShippingThreshold ?? STORE_SETTINGS.freeDeliveryThreshold),
              bkashEnabled: parsed.bkashEnabled !== undefined ? Boolean(parsed.bkashEnabled) : true,
              bkashMerchantNo: String(parsed.bkashMerchantNo || STORE_SETTINGS.bkashNumber),
              nagadEnabled: parsed.nagadEnabled !== undefined ? Boolean(parsed.nagadEnabled) : true,
              nagadMerchantNo: String(parsed.nagadMerchantNo || STORE_SETTINGS.nagadNumber),
              codEnabled: parsed.codEnabled !== undefined ? Boolean(parsed.codEnabled) : true,
              ziniPayEnabled: Boolean(parsed.ziniPayEnabled),
              customGateways: Array.isArray(parsed.customGateways) ? parsed.customGateways : []
            });
            setCustomGateways(mapPublicGateways(Array.isArray(parsed.customGateways) ? parsed.customGateways : []));
            if (!fetchFresh) return;
          }
        }
        const res = await fetch('/api/store/public-config', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok && data.storePublicConfig) {
          const pc = data.storePublicConfig;
          localStorage.setItem('bx_public_store_config', JSON.stringify(pc));
          setPublicStoreCfg({
            deliveryInsideDhaka: Number(pc.deliveryInsideDhaka ?? STORE_SETTINGS.deliveryInsideDhaka),
            deliveryDhakaSuburbs: Number(pc.deliveryDhakaSuburbs ?? STORE_SETTINGS.deliveryDhakaSuburbs),
            deliveryOutsideDhaka: Number(pc.deliveryOutsideDhaka ?? STORE_SETTINGS.deliveryOutsideDhaka),
            freeShippingThreshold: Number(pc.freeShippingThreshold ?? STORE_SETTINGS.freeDeliveryThreshold),
            bkashEnabled: pc.bkashEnabled !== undefined ? Boolean(pc.bkashEnabled) : true,
            bkashMerchantNo: String(pc.bkashMerchantNo || STORE_SETTINGS.bkashNumber),
            nagadEnabled: pc.nagadEnabled !== undefined ? Boolean(pc.nagadEnabled) : true,
            nagadMerchantNo: String(pc.nagadMerchantNo || STORE_SETTINGS.nagadNumber),
            codEnabled: pc.codEnabled !== undefined ? Boolean(pc.codEnabled) : true,
            ziniPayEnabled: Boolean(pc.ziniPayEnabled),
            customGateways: Array.isArray(pc.customGateways) ? pc.customGateways : []
          });
          setCustomGateways(mapPublicGateways(Array.isArray(pc.customGateways) ? pc.customGateways : []));
        }
      } catch {
        // ignore network error; fallback defaults remain
      }
    };

    void loadFromStorageOrApi(true);
    const onConfigUpdate = () => void loadFromStorageOrApi(false);
    window.addEventListener('bx_store_config_updated', onConfigUpdate);
    window.addEventListener('payment_gateways_updated', onConfigUpdate);
    return () => {
      window.removeEventListener('bx_store_config_updated', onConfigUpdate);
      window.removeEventListener('payment_gateways_updated', onConfigUpdate);
    };
  }, []);

  // Load connected integration apps (bKash, Nagad, Pathao, Steadfast, SMS)
  const [integrationApps, setIntegrationApps] = useState<AppIntegrationSetting[]>(() =>
    getStoredIntegrationApps()
  );

  useEffect(() => {
    const handleAppsUpdate = () => {
      setIntegrationApps(getStoredIntegrationApps());
    };
    handleAppsUpdate();
    window.addEventListener(APPS_SETTINGS_UPDATED_EVENT, handleAppsUpdate);
    return () => window.removeEventListener(APPS_SETTINGS_UPDATED_EVENT, handleAppsUpdate);
  }, []);

  const isBkashIntegrationEnabled =
    publicStoreCfg.bkashEnabled && (integrationApps.find((a) => a.id === 'app-bkash-pgw' || a.id === 'app-bkash')?.enabled ?? true);
  const isNagadIntegrationEnabled =
    publicStoreCfg.nagadEnabled && (integrationApps.find((a) => a.id === 'app-nagad')?.enabled ?? true);
  const isPathaoIntegrationEnabled = integrationApps.find((a) => a.id === 'app-pathao')?.enabled ?? true;
  const isSteadfastIntegrationEnabled = integrationApps.find((a) => a.id === 'app-steadfast')?.enabled ?? true;

  // Selected courier based on enabled integrations and customer preference
  const availableCouriers = [
    ...(isSteadfastIntegrationEnabled ? [{ id: 'steadfast', name: 'Steadfast Courier API', tag: 'Fast COD' }] : []),
    ...(isPathaoIntegrationEnabled ? [{ id: 'pathao', name: 'Pathao Courier Logistics', tag: 'Automated' }] : [])
  ];

  const [selectedCourierId, setSelectedCourierId] = useState<string>(() => {
    if (isSteadfastIntegrationEnabled) return 'steadfast';
    if (isPathaoIntegrationEnabled) return 'pathao';
    return 'default';
  });

  // Keep selected courier aligned with enabled couriers
  useEffect(() => {
    if (selectedCourierId === 'steadfast' && !isSteadfastIntegrationEnabled) {
      setSelectedCourierId(isPathaoIntegrationEnabled ? 'pathao' : 'default');
    } else if (selectedCourierId === 'pathao' && !isPathaoIntegrationEnabled) {
      setSelectedCourierId(isSteadfastIntegrationEnabled ? 'steadfast' : 'default');
    }
  }, [isSteadfastIntegrationEnabled, isPathaoIntegrationEnabled, selectedCourierId]);

  // Adjust payment method if selected payment is disabled from Apps/Store Settings
  useEffect(() => {
    if (paymentMethod === 'bkash' && !isBkashIntegrationEnabled) {
      setPaymentMethod('cod');
    } else if (paymentMethod === 'nagad' && !isNagadIntegrationEnabled) {
      setPaymentMethod('cod');
    } else if (paymentMethod === 'zinipay' && !publicStoreCfg.ziniPayEnabled) {
      setPaymentMethod('cod');
    }
  }, [isBkashIntegrationEnabled, isNagadIntegrationEnabled, publicStoreCfg.ziniPayEnabled, paymentMethod]);

  // Delivery fee logic driven by live Store Settings
  const isFreeDelivery = subtotal >= publicStoreCfg.freeShippingThreshold;
  const deliveryCharge = isFreeDelivery
    ? 0
    : cityDivision === 'Inside Dhaka'
    ? publicStoreCfg.deliveryInsideDhaka
    : cityDivision === 'Dhaka Suburbs'
    ? publicStoreCfg.deliveryDhakaSuburbs
    : publicStoreCfg.deliveryOutsideDhaka;

  // Coupon discount calculation (applied on post-bulk discounted subtotal)
  let discountAmount = 0;
  if (currentCoupon) {
    if (currentCoupon.discountType === 'percentage') {
      discountAmount = Math.round((subtotal * currentCoupon.amount) / 100);
    } else {
      discountAmount = Math.min(subtotal, currentCoupon.amount);
    }
  }

  const handleApplyCouponCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    setCouponSuccess('');

    const searchList = coupons && coupons.length > 0 ? coupons : VALID_COUPONS;
    const matched = searchList.find((c) => c.code.toUpperCase() === couponCodeInput.trim().toUpperCase());
    if (!matched) {
      setCouponError('অবৈধ কুপন কোড (Invalid coupon code)');
      return;
    }

    const todayIso = new Date().toISOString().split('T')[0];
    if (matched.status === 'expired' || (matched.expiryDate && matched.expiryDate < todayIso)) {
      setCouponError(`কুপন '${matched.code}' এর মেয়াদ শেষ হয়ে গেছে (Expired)`);
      return;
    }

    if (subtotal < matched.minSpend) {
      setCouponError(`এই কুপনের জন্য ন্যূনতম ৳${matched.minSpend.toLocaleString()} টাকার অর্ডার আবশ্যক`);
      return;
    }

    setCurrentCoupon(matched);
    setCouponSuccess(`কুপন '${matched.code}' সফলভাবে প্রয়োগ করা হয়েছে!`);
    setCouponCodeInput('');
  };

  const grandTotal = Math.max(0, subtotal - discountAmount + deliveryCharge);

  const selectedCustomGateway = customGateways.find((g) => g.id === paymentMethod);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;
    setErrorMsg('');

    // Validation
    if (!customerName.trim() || customerName.trim().length < 2) {
      setErrorMsg(
        lang === 'en'
          ? 'Please enter recipient full name'
          : 'অনুগ্রহ করে আপনার পুরো নাম লিখুন (Please enter your name)'
      );
      return;
    }

    const trimmedEmail = customerEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(
        lang === 'en'
          ? 'Please enter a valid email address'
          : 'অনুগ্রহ করে একটি সঠিক ইমেইল এড্রেস দিন'
      );
      return;
    }

    const normalizedPhone = normalizeBDPhoneTo11Digit(phone);
    if (!isValidBD11DigitMobile(normalizedPhone)) {
      setErrorMsg(
        lang === 'en'
          ? 'Please enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX)'
          : 'অনুগ্রহ করে একটি সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)'
      );
      return;
    }

    if (!address.trim() || address.trim().length < 5) {
      setErrorMsg(
        lang === 'en'
          ? 'Please enter your detailed delivery address (House, Road, Thana, District)'
          : 'অনুগ্রহ করে আপনার বিস্তারিত ডেলিভারি ঠিকানা লিখুন (বাসা/রোড/থানা/জেলা)'
      );
      return;
    }

    const zoneCheck = validateDeliveryZoneConsistency({
      cityDivision,
      district: selectedAddressId !== 'new' ? district : undefined,
      address: address.trim()
    });
    if (!zoneCheck.valid) {
      setErrorMsg(
        zoneCheck.error ||
          (lang === 'en'
            ? 'Selected delivery area does not match your delivery address/district.'
            : 'আপনার নির্বাচিত ডেলিভারি এলাকা এবং ঠিকানা/জেলার সাথে মিল নেই।')
      );
      return;
    }

    const isCustomMethod = customGateways.some((g) => g.id === paymentMethod);
    if (
      (paymentMethod === 'bkash' ||
        paymentMethod === 'nagad' ||
        paymentMethod === 'rocket' ||
        isCustomMethod) &&
      !trxId.trim()
    ) {
      setErrorMsg(
        lang === 'en'
          ? 'Please provide your payment TrxID'
          : 'অনুগ্রহ করে সফল পেমেন্টের পর TrxID বা ট্রানজেকশন আইডি প্রদান করুন'
      );
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    const generatedOrderId = `BX-${Math.floor(10000 + Math.random() * 90000)}`;

    const newOrder: Order = {
      id: generatedOrderId,
      clientRequestId,
      createdAt: new Date().toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      customerName: customerName.trim(),
      phone: normalizedPhone,
      customerEmail: trimmedEmail || undefined,
      address: address.trim(),
      cityDivision,
      district: zoneCheck.resolvedDistrict,
      deliveryCharge,
      items: itemsToCheckout.map((it, idx) => {
        const itemBreakdown = bulkPricing.itemBreakdowns[idx];
        return {
          productId: it.product.id,
          name: it.product.name,
          image: it.product.images[0],
          price: itemBreakdown ? itemBreakdown.discountedUnitPrice : it.product.price,
          originalUnitPrice: it.product.price,
          bulkDiscountPercent:
            itemBreakdown && itemBreakdown.discountPercent > 0
              ? itemBreakdown.discountPercent
              : undefined,
          bulkSavings:
            itemBreakdown && itemBreakdown.savings > 0 ? itemBreakdown.savings : undefined,
          quantity: it.quantity,
          color: it.selectedColor,
          size: it.selectedSize
        };
      }),
      rawSubtotal: totalBulkSavings > 0 ? rawSubtotal : undefined,
      bulkDiscount: totalBulkSavings > 0 ? totalBulkSavings : undefined,
      subtotal,
      discount: discountAmount,
      couponCode: currentCoupon?.code,
      total: grandTotal,
      paymentMethod,
      paymentStatus: 'unpaid',
      trxId: trxId.trim() || undefined,
      status: 'pending',
      courierName:
        selectedCourierId === 'steadfast' && isSteadfastIntegrationEnabled
          ? 'Steadfast Express API'
          : selectedCourierId === 'pathao' && isPathaoIntegrationEnabled
          ? 'Pathao Courier Logistics'
          : cityDivision === 'Inside Dhaka' || cityDivision === 'Dhaka Suburbs'
          ? 'Standard Dhaka Courier'
          : 'Standard Regional Courier',
      trackingNumber: `EXP-${Math.floor(100000 + Math.random() * 900000)}`,
      customerNotes: customerNotes.trim() || undefined,
      vendor: currentVendor,
      timeline: [
        {
          status: 'pending',
          title: 'Order Placed (অর্ডার গৃহীত হয়েছে)',
          description: `অর্ডার আইডি ${generatedOrderId} সিস্টেমে সফলভাবে সংরক্ষিত হয়েছে।`,
          timestamp: 'Just now',
          completed: true
        },
        {
          status: 'confirmed',
          title: 'Order Verification (ভেরিফিকেশন)',
          description: 'আমাদের কাস্টমার কেয়ার প্রতিনিধি ফোন কলের মাধ্যমে অর্ডার নিশ্চিত করবে।',
          timestamp: 'Upcoming (15-30 Mins)',
          completed: false
        },
        {
          status: 'processing',
          title: 'Warehouse Packing (প্যাকিং)',
          description: 'মান যাচাই ও বাবল র‍্যাপ দিয়ে প্যাকেজিং সম্পন্ন করা হবে।',
          timestamp: 'Estimated Today',
          completed: false
        },
        {
          status: 'shipped',
          title: 'Handed Over to Courier (কুরিয়ারে হস্তান্তর)',
          description: 'রাইডার পণ্য পৌঁছে দিতে আপনার ঠিকানার উদ্দেশ্যে রওনা হবে।',
          timestamp:
            cityDivision === 'Inside Dhaka' || cityDivision === 'Dhaka Suburbs'
              ? 'Within 24 - 48 Hours'
              : 'Within 48 Hours',
          completed: false
        },
        {
          status: 'delivered',
          title: 'Delivered (ডেলিভারি সম্পন্ন)',
          description: 'পণ্য হাতে পেয়ে মূল্য পরিশোধ করবেন।',
          timestamp: 'Pending Delivery',
          completed: false
        }
      ]
    };

    try {
      const completionResult = await onOrderCompleted(newOrder);
      const persistedOrder: Order =
        completionResult && typeof completionResult === 'object' && 'order' in completionResult
          ? completionResult.order
          : (completionResult as Order | undefined) || newOrder;
      const orderPaymentToken =
        completionResult &&
        typeof completionResult === 'object' &&
        'orderPaymentToken' in completionResult
          ? completionResult.orderPaymentToken
          : undefined;

      // Optionally save newly entered address to customer's Address Book without overwriting existing default
      if (saveNewAddress && customerSnapshot?.customer) {
        try {
          const addrRes = await addCustomerAddress({
            label: 'Other',
            fullName: customerName.trim(),
            phone: normalizedPhone,
            address: address.trim(),
            city: zoneCheck.resolvedDistrict,
            division: zoneCheck.resolvedDistrict,
            district: zoneCheck.resolvedDistrict,
            isDefaultShipping: savedAddresses.length === 0,
            isDefaultBilling: false
          });
          if (addrRes?.snapshot && onSavedAddressCreated) {
            onSavedAddressCreated(addrRes.snapshot);
          }
        } catch {
          // Order succeeded; ignore non-fatal address book save failure
        }
      }

      if (trimmedEmail) {
        markCartAsRecovered(trimmedEmail);
      } else if (normalizedPhone) {
        markCartAsRecovered(normalizedPhone);
      }

      // If customer selected BanglaXpress Pay (ZiNi Pay), create invoice and redirect cleanly
      if (paymentMethod === 'zinipay') {
        const ziniInit = await initiateZiniPayCheckout({
          orderId: persistedOrder.id,
          idempotencyKey: `zini_${persistedOrder.id}_${clientRequestId}`,
          paymentToken: orderPaymentToken
        });
        let safeGatewayUrl = '';
        try {
          const parsedUrl = new URL(ziniInit.paymentUrl);
          const host = parsedUrl.hostname.toLowerCase();
          if (
            parsedUrl.protocol === 'https:' &&
            (host === 'zinipay.com' || host.endsWith('.zinipay.com'))
          ) {
            safeGatewayUrl = parsedUrl.toString();
          }
        } catch {
          safeGatewayUrl = '';
        }
        if (!safeGatewayUrl) {
          throw new Error('Verified payment gateway link could not be validated.');
        }
        try {
          sessionStorage.setItem(
            'bx_pending_zinipay_tx',
            JSON.stringify({
              orderId: persistedOrder.id,
              transactionId: ziniInit.transactionId,
              paymentToken: orderPaymentToken || ''
            })
          );
        } catch {
          // ignore storage failure
        }
        submitLockRef.current = false;
        setIsSubmitting(false);
        onClose();
        window.location.assign(safeGatewayUrl);
        return;
      }

      try {
        confetti({
          particleCount: 120,
          spread: 70,
          origin: { y: 0.6 }
        });
      } catch {
        // ignore if not supported
      }

      submitLockRef.current = false;
      setIsSubmitting(false);
      onClose();
    } catch (err: any) {
      submitLockRef.current = false;
      setIsSubmitting(false);
      if (err?.code === 'SESSION_EXPIRED' || err?.status === 401 || err?.status === 403) {
        onSessionExpired?.();
        setErrorMsg(
          lang === 'en'
            ? 'Your login session has expired. Please log in again or verify your details below to place order as a guest.'
            : 'আপনার লগইন সেশন মেয়াদোত্তীর্ণ হয়েছে। পুনরায় লগ ইন করুন অথবা গেস্ট হিসেবে অর্ডার করতে তথ্য যাচাই করুন।'
        );
        return;
      }
      setErrorMsg(err?.message || 'Unable to place order. Please review your details and try again.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div
        className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl relative animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-rose-600 to-red-600 p-4 sm:p-5 text-white flex items-center justify-between rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight">
                {lang === 'en' ? 'Fast Express Checkout' : '১-ক্লিক দ্রুত চেকআউট (Fast Express Checkout)'}
              </h2>
              <p className="text-xs text-rose-100 font-medium">
                {lang === 'en'
                  ? 'Fill out the simple form below to place your order'
                  : 'অর্ডার করতে নিচের তথ্যগুলো দিয়ে ফরমটি পূরণ করুন'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmitOrder} className="p-4 sm:p-6 space-y-5">
          
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2 animate-shake">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Left Column: Customer Form (7 cols) */}
            <div className="md:col-span-7 space-y-4">

              {/* Subtle Guest Login Prompt OR Signed-in Account & Address Book Trigger */}
              {!customerSnapshot?.customer ? (
                onRequestLogin && (
                  <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                    <span className="text-emerald-950 font-medium">
                      {lang === 'en'
                        ? 'Already have an account? Log in for faster checkout.'
                        : 'আগে থেকেই অ্যাকাউন্ট আছে? দ্রুত চেকআউটের জন্য লগ ইন করুন।'}
                    </span>
                    <button
                      id="checkout-login-prompt-btn"
                      type="button"
                      onClick={onRequestLogin}
                      className="px-2.5 py-1 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold text-[11px] shrink-0 transition-colors cursor-pointer"
                    >
                      {lang === 'en' ? 'Log in' : 'লগ ইন'}
                    </button>
                  </div>
                )
              ) : (
                <div className="space-y-2">
                  <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CheckCircle className="w-3.5 h-3.5 text-[#006B3C] shrink-0" />
                      <span className="text-emerald-950 font-semibold truncate">
                        {lang === 'en'
                          ? `Signed in as ${customerSnapshot.customer.fullName}`
                          : `${customerSnapshot.customer.fullName} হিসেবে লগইন করা`}
                      </span>
                      <span className="text-[10px] font-mono text-emerald-700 bg-white px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                        {customerSnapshot.customer.id}
                      </span>
                    </div>
                    {savedAddresses.length > 0 && (
                      <button
                        id="checkout-change-address-btn"
                        type="button"
                        onClick={() => setShowAddressSelector((v) => !v)}
                        className="text-[11px] font-bold text-[#006B3C] hover:text-[#004F2D] underline shrink-0 cursor-pointer"
                      >
                        {showAddressSelector
                          ? lang === 'en'
                            ? 'Hide Addresses'
                            : 'বন্ধ করুন'
                          : lang === 'en'
                          ? 'Change Address'
                          : 'ঠিকানা পরিবর্তন'}
                      </button>
                    )}
                  </div>

                  {showAddressSelector && savedAddresses.length > 0 && (
                    <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1.5">
                      <p className="text-[11px] font-bold text-gray-700">
                        {lang === 'en' ? 'Select Saved Shipping Address' : 'সংরক্ষিত ঠিকানা বেছে নিন'}
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {savedAddresses.map((addr) => {
                          const isSelected = selectedAddressId === addr.id;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => {
                                applySavedAddressToForm(addr, customerSnapshot.customer);
                                setShowAddressSelector(false);
                              }}
                              className={`w-full text-left p-2 rounded-lg border text-xs transition-all cursor-pointer ${
                                isSelected
                                  ? 'border-[#006B3C] bg-emerald-50/70'
                                  : 'border-gray-200 bg-white hover:border-gray-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-gray-900">
                                  {addr.label} • {addr.fullName}
                                </span>
                                {addr.isDefaultShipping && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-[#006B3C]">
                                    {lang === 'en' ? 'Default' : 'ডিফল্ট'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-gray-600 truncate">
                                {addr.address}, {addr.district}
                              </p>
                              <p className="text-[10.5px] font-mono text-gray-500">
                                {normalizeBDPhoneTo11Digit(addr.phone)}
                              </p>
                            </button>
                          );
                        })}
                        <button
                          id="checkout-use-new-address-btn"
                          type="button"
                          onClick={() => {
                            setSelectedAddressId('new');
                            setAddress('');
                            setDistrict('Dhaka');
                            setCityDivision('Inside Dhaka');
                            setSaveNewAddress(false);
                            setShowAddressSelector(false);
                          }}
                          className={`w-full text-left p-2 rounded-lg border border-dashed text-xs font-bold transition-all cursor-pointer ${
                            selectedAddressId === 'new'
                              ? 'border-[#006B3C] bg-emerald-50/50 text-[#006B3C]'
                              : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
                          }`}
                        >
                          {lang === 'en' ? '+ Enter New Delivery Address' : '+ নতুন ডেলিভারি ঠিকানা লিখুন'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-gray-800 mb-1 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-rose-600" />
                  <span>{lang === 'en' ? 'Your Full Name *' : 'আপনার পুরো নাম (Full Name) *'}</span>
                </label>
                <input
                  id="checkout-name-input"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={lang === 'en' ? 'e.g. John Doe / Tanvir Hasan' : 'যেমন: মোঃ তানভীর হাসান'}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-xs sm:text-sm text-gray-900 outline-none focus:bg-white focus:border-rose-600 focus:ring-2 focus:ring-rose-100 transition-all"
                />
              </div>

              {/* Email Address (for order receipts & abandoned recovery) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-gray-800 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-rose-600" />
                    <span>{lang === 'en' ? 'Email Address' : 'ইমেইল এড্রেস (Email Address)'}</span>
                  </label>
                  <span className="text-[10px] text-gray-400 font-medium">
                    {lang === 'en' ? 'For receipts & order tracking' : 'রশিদ ও ডিসকাউন্ট অফার পেতে'}
                  </span>
                </div>
                <input
                  id="checkout-email-input"
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder={lang === 'en' ? 'e.g. customer@example.com' : 'যেমন: customer@example.com'}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-xs sm:text-sm text-gray-900 outline-none focus:bg-white focus:border-rose-600 focus:ring-2 focus:ring-rose-100 transition-all"
                />
              </div>

              {/* Mobile Phone */}
              <div>
                <label className="block text-xs font-bold text-gray-800 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-rose-600" />
                  <span>{lang === 'en' ? '11-Digit Mobile Number *' : '১১ ডিজিটের মোবাইল নম্বর (Phone Number) *'}</span>
                </label>
                <input
                  id="checkout-phone-input"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={lang === 'en' ? 'e.g. 01712345678' : 'যেমন: 01712345678'}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-xs sm:text-sm text-gray-900 font-mono outline-none focus:bg-white focus:border-rose-600 focus:ring-2 focus:ring-rose-100 transition-all"
                />
              </div>

              {/* Delivery Zone Selection */}
              <div>
                <label className="block text-xs font-bold text-gray-800 mb-1.5 flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-rose-600" />
                  <span>{lang === 'en' ? 'Select Delivery Area *' : 'ডেলিভারি এলাকা নির্বাচন করুন (Delivery Area) *'}</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    id="checkout-zone-inside-btn"
                    type="button"
                    onClick={() => {
                      const check = validateDeliveryZoneConsistency({
                        cityDivision: 'Inside Dhaka',
                        district: selectedAddressId !== 'new' ? district : undefined,
                        address
                      });
                      if (!check.valid) {
                        setErrorMsg(
                          check.error ||
                            (lang === 'en'
                              ? 'Your current delivery address is outside Dhaka.'
                              : 'আপনার দেওয়া ঠিকানা ঢাকা সিটির বাইরে।')
                        );
                        return;
                      }
                      setErrorMsg('');
                      setCityDivision('Inside Dhaka');
                      setDistrict('Dhaka');
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      cityDivision === 'Inside Dhaka'
                        ? 'border-rose-600 bg-rose-50/70 ring-2 ring-rose-200'
                        : 'border-gray-200 hover:border-gray-300 bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-gray-900">
                        {lang === 'en' ? 'Inside Dhaka City' : 'ঢাকা সিটির ভেতরে'}
                      </span>
                      <span className="text-xs font-black text-rose-600 shrink-0">৳{publicStoreCfg.deliveryInsideDhaka}</span>
                    </div>
                    <p className="text-[10.5px] text-gray-500 mt-0.5">
                      {lang === 'en' ? 'Delivery in 24 - 48 hours' : '২৪ - ৪৮ ঘণ্টায় ডেলিভারি'}
                    </p>
                  </button>

                  <button
                    id="checkout-zone-suburbs-btn"
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setCityDivision('Dhaka Suburbs');
                      if (!district || district === 'Outside Dhaka') {
                        setDistrict('Dhaka Suburbs');
                      }
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      cityDivision === 'Dhaka Suburbs'
                        ? 'border-rose-600 bg-rose-50/70 ring-2 ring-rose-200'
                        : 'border-gray-200 hover:border-gray-300 bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-gray-900">
                        {lang === 'en' ? 'Dhaka Suburbs' : 'ঢাকা উপশহর'}
                      </span>
                      <span className="text-xs font-black text-rose-600 shrink-0">{publicStoreCfg.deliveryDhakaSuburbs}৳</span>
                    </div>
                    <p className="text-[10.5px] text-gray-500 mt-0.5">
                      {lang === 'en' ? 'Delivery in 24-48 hours' : '২৪ - ৪৮ ঘণ্টায় ডেলিভারি'}
                    </p>
                  </button>

                  <button
                    id="checkout-zone-outside-btn"
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setCityDivision('Outside Dhaka');
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      cityDivision === 'Outside Dhaka'
                        ? 'border-rose-600 bg-rose-50/70 ring-2 ring-rose-200'
                        : 'border-gray-200 hover:border-gray-300 bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-gray-900">
                        {lang === 'en' ? 'Outside Dhaka City' : 'ঢাকা সিটির বাইরে'}
                      </span>
                      <span className="text-xs font-black text-rose-600 shrink-0">৳{publicStoreCfg.deliveryOutsideDhaka}</span>
                    </div>
                    <p className="text-[10.5px] text-gray-500 mt-0.5">
                      {lang === 'en' ? 'Nationwide 48 - 72 hours' : 'সারাদেশে ৪৮ - ৭২ ঘণ্টায়'}
                    </p>
                  </button>
                </div>

                {/* Connected Courier Partners (Visible only when integrations are enabled in Apps) */}
                {availableCouriers.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-gray-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1">
                        <span>সক্রিয় লজিস্টিকস পার্টনার (Active Couriers):</span>
                      </span>
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        {availableCouriers.length} টি সচল
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {availableCouriers.map((courier) => (
                        <button
                          key={courier.id}
                          type="button"
                          onClick={() => setSelectedCourierId(courier.id)}
                          className={`p-2 rounded-lg border text-left flex items-center justify-between transition-all ${
                            selectedCourierId === courier.id
                              ? 'border-rose-600 bg-rose-50/50 ring-1 ring-rose-300 font-bold text-gray-900'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            <Truck className={`w-3.5 h-3.5 shrink-0 ${courier.id === 'pathao' ? 'text-red-500' : 'text-emerald-600'}`} />
                            <span className="text-[11px] truncate">{courier.name}</span>
                          </div>
                          <span className="text-[9px] font-mono px-1 py-0.5 bg-gray-100 rounded text-gray-600 shrink-0 ml-1">
                            {courier.tag}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Full Address */}
              <div>
                <label className="block text-xs font-bold text-gray-800 mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-rose-600" />
                  <span>{lang === 'en' ? 'Detailed Delivery Address *' : 'সম্পূর্ণ ডেলিভারি ঠিকানা (Detailed Delivery Address) *'}</span>
                </label>
                <textarea
                  id="checkout-address-input"
                  required
                  rows={2}
                  value={address}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setAddress(nextVal);
                    if (cityDivision !== 'Dhaka Suburbs') {
                      const matched = detectDistrictAndZone({ address: nextVal });
                      if (matched.inferredZone === 'Outside Dhaka' && matched.inferredDistrict) {
                        setDistrict(matched.inferredDistrict);
                        setCityDivision('Outside Dhaka');
                      } else if (matched.inferredZone === 'Inside Dhaka') {
                        setDistrict('Dhaka');
                        setCityDivision('Inside Dhaka');
                      }
                    }
                  }}
                  placeholder={lang === 'en' ? 'House no, Road no, Area, Thana, District...' : 'যেমন: বাসা/ফ্ল্যাট নং, রোড নং, এলাকা/থানা, জেলা...'}
                  className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-xs sm:text-sm text-gray-900 outline-none focus:bg-white focus:border-rose-600 focus:ring-2 focus:ring-rose-100 transition-all resize-none"
                />

                {customerSnapshot?.customer &&
                  (selectedAddressId === 'new' ||
                    address.trim() !==
                      (
                        savedAddresses.find((a) => a.id === selectedAddressId)?.address || ''
                      ).trim()) && (
                    <label className="mt-2 inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none">
                      <input
                        id="checkout-save-address-checkbox"
                        type="checkbox"
                        checked={saveNewAddress}
                        onChange={(e) => setSaveNewAddress(e.target.checked)}
                        className="rounded border-gray-300 text-[#006B3C] focus:ring-[#006B3C]"
                      />
                      <span>
                        {lang === 'en'
                          ? 'Save this address to my Address Book'
                          : 'এই ঠিকানাটি আমার অ্যাড্রেস বুকে সেভ করুন'}
                      </span>
                    </label>
                  )}
              </div>

              {/* Payment Methods with Customization */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-gray-800 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5 text-rose-600" />
                    <span>{lang === 'en' ? 'Select Payment Method *' : 'পেমেন্ট পদ্ধতি নির্বাচন করুন (Payment Method) *'}</span>
                  </label>
                </div>

                {/* Advance payment notice if enabled for this vendor */}
                {vendorConfig.requireAdvancePayment && (
                  <div className="mb-2.5 p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {lang === 'en'
                          ? `Advance Payment Required: ৳${vendorConfig.advanceAmount || 100}`
                          : `অগ্রিম পেমেন্ট শর্ত: ৳${vendorConfig.advanceAmount || 100} অগ্রিম পরিশোধ করতে হবে`}
                      </p>
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        {vendorConfig.advanceNote || (lang === 'en' ? 'Delivery charge is required in advance via bKash/Nagad.' : 'এই ভেন্ডরের অর্ডারে ডেলিভারি চার্জ বিকাশ বা নগদে অগ্রিম পরিশোধ সাপেক্ষে কনফার্ম হবে।')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Product / Delivery Verification Note */}
                <div className="mb-2.5 px-3 py-2 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-700 flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    {vendorConfig.checkoutNote || (lang === 'en' ? 'Inspect and check all original products at delivery time before payment.' : 'অরিজিনাল সকল প্রোডাক্ট ডেলিভারির সময় চেক করে দেখে মূল্য পরিশোধ করুন।')}
                  </span>
                </div>
                
                <div className="space-y-2">
                  {/* Cash on delivery */}
                  {vendorConfig.allowedPaymentMethods?.includes('cod') ? (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        paymentMethod === 'cod'
                          ? 'border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-200'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                          className="text-rose-600 focus:ring-rose-500"
                        />
                        <div>
                          <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                            <Banknote className="w-4 h-4 text-emerald-600" />
                            <span>{lang === 'en' ? 'Cash on Delivery (COD)' : 'ক্যাশ অন ডেলিভারি (Cash on Delivery)'}</span>
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {lang === 'en' ? 'Pay cash after receiving and inspecting the package' : 'পণ্য হাতে পেয়ে দেখে মূল্য পরিশোধ করুন'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold">
                        {lang === 'en' ? 'Popular' : 'জনপ্রিয়'}
                      </span>
                    </label>
                  ) : (
                    <div className="p-2.5 bg-gray-100 rounded-xl text-gray-400 text-xs flex items-center gap-2">
                      <Banknote className="w-4 h-4" />
                      <span className="text-[11px]">
                        {lang === 'en' ? 'Cash on Delivery (Not available for this vendor)' : 'ক্যাশ অন ডেলিভারি (এই ভেন্ডরের জন্য প্রযোজ্য নয়)'}
                      </span>
                    </div>
                  )}

                  {/* BanglaXpress Pay Online (ZiNi Pay — bKash, Nagad, Rocket & Cards) */}
                  {publicStoreCfg.ziniPayEnabled && (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        paymentMethod === 'zinipay'
                          ? 'border-[#006B3C] bg-emerald-50/70 ring-2 ring-emerald-200'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === 'zinipay'}
                          onChange={() => setPaymentMethod('zinipay')}
                          className="text-[#006B3C] focus:ring-[#006B3C]"
                        />
                        <div>
                          <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-[#006B3C]" />
                            <span>
                              {lang === 'en'
                                ? 'BanglaXpress Pay (bKash / Nagad / Cards)'
                                : 'BanglaXpress Pay (অনলাইন পেমেন্ট — বিকাশ / নগদ / কার্ড)'}
                            </span>
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {lang === 'en'
                              ? 'Instant automated verification via ZiNi Pay secure checkout'
                              : 'অর্ডার কনফার্মের পর নিরাপদ পেমেন্ট পেজে অটোমেটিক ভেরিফিকেশন হবে'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                        Instant Pay
                      </span>
                    </label>
                  )}

                  {/* bKash - shown only if allowed by vendor AND enabled in Apps/Integrations */}
                  {isBkashIntegrationEnabled && vendorConfig.allowedPaymentMethods?.includes('bkash') && (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        paymentMethod === 'bkash'
                          ? 'border-pink-600 bg-pink-50/60 ring-2 ring-pink-200'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === 'bkash'}
                          onChange={() => setPaymentMethod('bkash')}
                          className="text-rose-600 focus:ring-rose-500"
                        />
                        <div>
                          <p className="text-xs font-bold text-gray-900">
                            বিকাশ (bKash Merchant Pay)
                          </p>
                          <p className="text-[11px] text-gray-500">
                            মার্চেন্ট নাম্বার: {vendorConfig.customBkashNumber || publicStoreCfg.bkashMerchantNo}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded">
                        বিকাশ
                      </span>
                    </label>
                  )}

                  {/* Nagad - shown only if allowed by vendor AND enabled in Apps/Integrations */}
                  {isNagadIntegrationEnabled && vendorConfig.allowedPaymentMethods?.includes('nagad') && (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        paymentMethod === 'nagad'
                          ? 'border-orange-600 bg-orange-50/60 ring-2 ring-orange-200'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === 'nagad'}
                          onChange={() => setPaymentMethod('nagad')}
                          className="text-rose-600 focus:ring-rose-500"
                        />
                        <div>
                          <p className="text-xs font-bold text-gray-900">
                            নগদ (Nagad Merchant Pay)
                          </p>
                          <p className="text-[11px] text-gray-500">
                            মার্চেন্ট নাম্বার: {vendorConfig.customNagadNumber || publicStoreCfg.nagadMerchantNo}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded">
                        নগদ
                      </span>
                    </label>
                  )}

                  {/* Custom API Payment Gateways (Upay, Rocket, AamarPay, etc.) */}
                  {vendorConfig.allowedPaymentMethods?.includes('custom') && customGateways.map((gw) => (
                    <label
                      key={gw.id}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        paymentMethod === gw.id
                          ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-200'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === gw.id}
                          onChange={() => setPaymentMethod(gw.id)}
                          className="text-blue-600 focus:ring-blue-500"
                        />
                        <div>
                          <p className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                            <span>{gw.name}</span>
                            {gw.mode === 'sandbox' && (
                              <span className="text-[9px] font-bold px-1 py-0.2 bg-amber-100 text-amber-800 rounded">
                                Test
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {gw.merchantId ? `মার্চেন্ট আইডি: ${gw.merchantId}` : gw.provider}
                          </p>
                        </div>
                      </div>
                      <span
                        className="text-[10px] font-mono font-black text-white px-2 py-0.5 rounded shadow-2xs"
                        style={{ backgroundColor: gw.iconBg || '#0057B8' }}
                      >
                        {gw.iconText || 'PAY'}
                      </span>
                    </label>
                  ))}
                </div>

                {/* If BanglaXpress Pay (ZiNi Pay) selected, show secure redirect note */}
                {paymentMethod === 'zinipay' && (
                  <div className="mt-3 p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-1 text-xs">
                    <p className="font-semibold text-emerald-950 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#006B3C]" />
                      <span>
                        {lang === 'en'
                          ? 'Automated Secure Payment'
                          : 'স্বয়ংক্রিয় নিরাপদ পেমেন্ট নির্দেশিকা'}
                      </span>
                    </p>
                    <p className="text-emerald-900 text-[11px]">
                      {lang === 'en'
                        ? `After clicking Confirm Order, you will be redirected to BanglaXpress Pay (ZiNi Pay) to pay ৳${grandTotal.toLocaleString()} securely via bKash, Nagad, Rocket or Card.`
                        : `অর্ডার কনফার্ম বাটনে ক্লিক করার পর আপনাকে নিরাপদ BanglaXpress Pay (ZiNi Pay) পেজে নেওয়া হবে, যেখানে ৳${grandTotal.toLocaleString()} সহজেই পরিশোধ করতে পারবেন।`}
                    </p>
                  </div>
                )}

                {/* If bKash or Nagad chosen, show TrxID input */}
                {(paymentMethod === 'bkash' || paymentMethod === 'nagad') && (
                  <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
                    <p className="font-semibold text-slate-800">
                      পেমেন্ট নির্দেশিকা:
                    </p>
                    <p className="text-slate-600 text-[11px]">
                      আপনার {paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} অ্যাপ থেকে Make Payment অপশনে গিয়ে মোট{' '}
                      <strong className="text-rose-600">৳{grandTotal.toLocaleString()}</strong> টাকা পেমেন্ট করুন এবং নিচের ঘরে প্রাপ্ত TrxID লিখুন।
                    </p>
                    <input
                      type="text"
                      required
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                      placeholder="যেমন: BK9A72619Z"
                      className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-xs font-mono uppercase outline-none focus:border-rose-600"
                    />
                  </div>
                )}

                {/* If Custom API Gateway chosen, show custom instruction & TrxID input */}
                {selectedCustomGateway && (
                  <div className="mt-3 p-3 bg-blue-50/50 rounded-xl border border-blue-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-blue-950 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                        <span>{selectedCustomGateway.name} নির্দেশিকা:</span>
                      </p>
                      <span className="text-[10px] font-mono font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                        API Direct Checkout
                      </span>
                    </div>
                    <p className="text-slate-700 text-[11px]">
                      {selectedCustomGateway.checkoutInstructions ||
                        `আপনার ${selectedCustomGateway.provider} একাউন্ট থেকে মোট ৳${grandTotal.toLocaleString()} পেমেন্ট সম্পন্ন করে নিচের বক্সে TrxID প্রদান করুন।`}
                    </p>
                    {selectedCustomGateway.merchantId && (
                      <p className="text-[11px] text-blue-900 font-mono bg-white p-1.5 rounded border border-blue-100 inline-block">
                        Merchant Acc: <strong>{selectedCustomGateway.merchantId}</strong>
                      </p>
                    )}
                    <input
                      type="text"
                      required
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                      placeholder="যেমন: UP7910294 অথবা TrxID"
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-lg text-xs font-mono uppercase outline-none focus:border-blue-600"
                    />
                  </div>
                )}
              </div>

            </div>

            {/* Right Column: Order Summary & Review (5 cols) */}
            <div className="md:col-span-5 bg-gray-50 rounded-2xl p-4 border border-gray-200 flex flex-col justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700 mb-3 pb-2 border-b border-gray-200">
                  {lang === 'en' ? `Order Items (${itemsToCheckout.length})` : `অর্ডারকৃত পণ্যের তালিকা (${itemsToCheckout.length})`}
                </h3>

                {/* Items list */}
                <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                  {itemsToCheckout.map((it, idx) => {
                    const itemBulk = bulkPricing.itemBreakdowns[idx];
                    return (
                      <div key={idx} className="flex items-center gap-2.5 bg-white p-2 rounded-xl border border-gray-200">
                        <img
                          src={getPrimaryProductImage(it.product)}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImgErrorWithFallbacks(e, resolveProductImageCandidates(it.product).slice(1))}
                          className="w-11 h-11 rounded-lg object-cover bg-gray-100 flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">
                            {getProductTitle(it.product, lang)}
                          </p>
                          {it.selectedColor && (
                            <p className="text-[10.5px] text-gray-500 truncate">
                              {lang === 'en' ? 'Color: ' : 'রঙ: '}{getDisplayNameForColor(it.selectedColor)}
                            </p>
                          )}
                          {itemBulk?.activeTier && (
                            <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                              <Layers className="w-2.5 h-2.5" />
                              -{itemBulk.discountPercent}% {lang === 'en' ? 'Bulk Off' : 'বাল্ক ছাড়'} (-৳{itemBulk.savings.toLocaleString()})
                            </span>
                          )}
                          <div className="flex justify-between items-center text-xs mt-0.5">
                            <span className="text-gray-500">{lang === 'en' ? 'Qty: ' : 'পরিমাণ: '}{it.quantity}</span>
                            <div className="flex items-baseline gap-1.5">
                              {itemBulk && itemBulk.savings > 0 && (
                                <span className="text-[10.5px] text-gray-400 line-through font-mono">
                                  ৳{itemBulk.originalLineTotal.toLocaleString()}
                                </span>
                              )}
                              <span className="font-bold text-rose-600 font-mono">
                                ৳{(itemBulk ? itemBulk.lineTotal : it.product.price * it.quantity).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Coupon Code Section in Checkout */}
                <div className="mt-3 pt-3 border-t border-gray-200">
                  {currentCoupon ? (
                    <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl text-xs">
                      <div className="flex items-center gap-1.5 text-emerald-800">
                        <Tag className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{lang === 'en' ? 'Coupon: ' : 'কুপন কোড: '}<strong>{currentCoupon.code}</strong> (-৳{discountAmount})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentCoupon(null);
                          setCouponSuccess('');
                          setCouponError('');
                        }}
                        className="text-rose-600 hover:text-rose-800 font-bold text-xs cursor-pointer"
                      >
                        {lang === 'en' ? 'Remove' : 'মুছুন'}
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={couponCodeInput}
                          onChange={(e) => setCouponCodeInput(e.target.value)}
                          placeholder={lang === 'en' ? 'Enter coupon code' : 'কুপন কোড লিখুন'}
                          className="flex-1 px-2.5 py-1.5 text-xs uppercase bg-white border border-gray-300 rounded-lg outline-none focus:border-rose-500 font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCouponCheckout}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          {lang === 'en' ? 'Apply' : 'প্রয়োগ'}
                        </button>
                      </div>
                      {couponError && <p className="text-[11px] text-rose-600 mt-1">{couponError}</p>}
                      {couponSuccess && <p className="text-[11px] text-emerald-600 mt-1">{couponSuccess}</p>}
                    </div>
                  )}
                </div>

                {/* Calculation breakdown */}
                <div className="mt-4 pt-3 border-t border-gray-200 space-y-1.5 text-xs text-gray-600">
                  <div className="flex justify-between">
                    <span>{lang === 'en' ? 'Subtotal' : 'পণ্যের মোট দাম (Subtotal)'}</span>
                    <span className="font-semibold text-gray-900">
                      ৳{(totalBulkSavings > 0 ? rawSubtotal : subtotal).toLocaleString()}
                    </span>
                  </div>

                  {totalBulkSavings > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span className="flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Bulk Tier Discount' : 'বাল্ক ভলিউম ডিসকাউন্ট'}
                      </span>
                      <span>-৳{totalBulkSavings.toLocaleString()}</span>
                    </div>
                  )}

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-semibold">
                      <span>{lang === 'en' ? 'Coupon Discount' : 'কুপন ডিসকাউন্ট'}</span>
                      <span>-৳{discountAmount.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span>{lang === 'en' ? 'Delivery Charge' : 'ডেলিভারি চার্জ'}</span>
                    <span className="font-semibold text-gray-900">
                      {deliveryCharge === 0 ? (
                        <span className="text-emerald-600 font-bold">{lang === 'en' ? 'Free Delivery' : 'ফ্রি ডেলিভারি'}</span>
                      ) : (
                        `৳${deliveryCharge}`
                      )}
                    </span>
                  </div>

                  <div className="flex justify-between text-sm font-black text-gray-900 pt-2 border-t border-gray-200">
                    <span>{lang === 'en' ? 'Total Amount Payable:' : 'সর্বমোট প্রদেয় বিল:'}</span>
                    <span className="text-lg text-rose-600 font-mono font-black">
                      ৳{grandTotal.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="mt-3 p-2.5 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 space-y-1">
                  <p className="flex items-center gap-1 font-semibold">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    {lang === 'en' ? 'Order without any advance payment' : 'কোনো অগ্রিম পেমেন্ট ছাড়াই অর্ডার করুন'}
                  </p>
                  <p className="text-emerald-700">
                    {lang === 'en'
                      ? 'Inspect the package upon delivery before paying the delivery agent.'
                      : 'পণ্য রিসিভ করে চেক করার পর ডেলিভারি ম্যানকে সম্পূর্ণ মূল্য পরিশোধ করবেন।'}
                  </p>
                </div>
              </div>

              {/* Submit Button */}
              <div className="mt-5">
                <button
                  id="fast-checkout-submit-btn"
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-75 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-600/30 hover:shadow-rose-600/50 transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <CheckCircle className="w-5 h-5" />
                      <span>
                        {lang === 'en'
                          ? `Confirm Order • ৳${grandTotal.toLocaleString()}`
                          : `অর্ডার কনফার্ম করুন • ৳${grandTotal.toLocaleString()}`}
                      </span>
                    </>
                  )}
                </button>
              </div>

            </div>

          </div>

        </form>

      </div>
    </div>
  );
};
