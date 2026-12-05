import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  LayoutDashboard,
  ShoppingCart,
  DollarSign,
  Package,
  Truck,
  Search,
  CheckCircle,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Plus,
  Tag,
  Edit,
  Trash2,
  Copy,
  LogOut,
  ShieldCheck,
  Sparkles,
  Sliders,
  Image as ImageIcon,
  Check,
  ChevronRight,
  Filter,
  FileSpreadsheet,
  Menu,
  Eye,
  Bell,
  BellRing,
  Store,
  DownloadCloud,
  ExternalLink,
  Printer,
  RefreshCw,
  Mail,
  MessageSquare,
  Send,
  Volume2,
  VolumeX,
  CheckCheck
} from 'lucide-react';
import { CartItem, Order, OrderStatus, Product, ThemeConfig, Coupon } from '../types';
import { AdminLogin } from './Admin/AdminLogin';
import { ShopifyProductEditor } from './Admin/ShopifyProductEditor';
import { BulkProductImportModal } from './Admin/BulkProductImportModal';
import { DropshipProductImportModal } from './Admin/DropshipProductImportModal';
import { ShopifySidebar, ShopifyNavTab } from './Admin/ShopifySidebar';
import { generateProductUrl } from '../utils/productUrl';
import {
  adminFetch,
  BX_ADMIN_SESSION_EXPIRED_EVENT,
  fetchAdminMe,
  getAdminProfile,
  getAdminToken,
  logoutAdmin
} from '../utils/adminAuth';
import {
  getPrimaryProductImage,
  handleImgErrorWithFallbacks,
  resolveProductImageCandidates
} from '../utils/imageFallback';

// Subviews
import { ShopifyHomeView } from './Admin/views/ShopifyHomeView';
import { ShopifyCollectionsView } from './Admin/views/ShopifyCollectionsView';
import { ShopifyInventoryView } from './Admin/views/ShopifyInventoryView';
import { ShopifyPurchaseOrdersView } from './Admin/views/ShopifyPurchaseOrdersView';
import { ShopifyTransfersView } from './Admin/views/ShopifyTransfersView';
import { ShopifyGiftCardsView } from './Admin/views/ShopifyGiftCardsView';
import { CustomerManagementHub } from './Admin/views/CustomerManagementHub';
import { ShopifyGrowthView } from './Admin/views/ShopifyGrowthView';
import { ShopifyDiscountsView } from './Admin/views/ShopifyDiscountsView';
import { AnalyticsDashboard } from './Admin/AnalyticsDashboard';
import { SupplierAnalyticsDashboard } from './Admin/SupplierAnalyticsDashboard';
import { ShopifyAnalyticsView } from './Admin/views/ShopifyAnalyticsView';
import { ShopifyContentView } from './Admin/views/ShopifyContentView';
import { ShopifyMarketsView } from './Admin/views/ShopifyMarketsView';
import { ShopifySalesChannelsView } from './Admin/views/ShopifySalesChannelsView';
import { ShopifyAppsView } from './Admin/views/ShopifyAppsView';
import { ShopifySidekickView } from './Admin/views/ShopifySidekickModal';
import { ShopifySettingsView } from './Admin/views/ShopifySettingsView';
import { ShopifyVendorPaymentsView } from './Admin/views/ShopifyVendorPaymentsView';
import { ShopifyBillingView } from './Admin/views/ShopifyBillingView';
import { DropshippingHub } from './Admin/Dropshipping/DropshippingHub';
import { DropshipSubmenuTab } from './Admin/Dropshipping/DropshipAnalyticsAndHistory';
import { SeoMarketingHub } from './Admin/SeoMarketing/SeoMarketingHub';
import type { SeoMarketingSubmenuTab } from '../types/seoMarketing';
import { ShopifyThemeCustomizer } from './Admin/views/ShopifyThemeCustomizer';
import { FooterSettingsEditor } from './Admin/views/FooterSettingsEditor';
import { ShopifySEOGeneratorView } from './Admin/views/ShopifySEOGeneratorView';
import { ShopifyAbandonedCheckoutsView } from './Admin/views/ShopifyAbandonedCheckoutsView';
import { ShopifyOrderDetailView } from './Admin/views/ShopifyOrderDetailView';
import { CourierIntegrationDashboard } from './Admin/views/CourierIntegrationDashboard';
import { AdminQualityControlView } from './Admin/views/AdminQualityControlView';
import { CustomerNotificationModal } from './Admin/views/CustomerNotificationModal';
import { CustomerMessagesView } from './Admin/views/CustomerMessagesView';
import { AdminReviewsView } from './Admin/views/AdminReviewsView';
import { OrderConfirmationModal } from './OrderConfirmationModal';
import { getStoredAbandonedCarts } from '../utils/abandonedCartManager';
import { DEFAULT_THEME_CONFIG } from '../data/defaultThemeConfig';
import {
  AdminOrderNotification,
  ADMIN_NOTIFICATIONS_STORAGE_KEY,
  BX_ADMIN_NOTIFICATIONS_EVENT,
  BX_NEW_ORDER_EVENT,
  clearAllNotifications,
  getNotificationSoundEnabled,
  getStoredAdminNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  playNewOrderChime,
  setNotificationSoundEnabled,
  syncNotificationsWithOrders
} from '../utils/orderNotificationManager';
import {
  BX_INVENTORY_THRESHOLD_EVENT,
  getInventoryAlertSummary,
  getLowStockThreshold,
  getProductLowStockThresholds,
  isProductLowStock,
  isProductOutOfStock
} from '../utils/inventoryAlertManager';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  onUpdateOrderStatus: (orderId: string, newStatus: OrderStatus) => void;
  onUpdateOrder?: (updatedOrder: Order) => void;
  onPosOrderCompleted?: (order: Order, updatedStockByProductId?: Record<string, number>) => void;
  products: Product[];
  onAddNewProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onSyncProductState?: (product: Product) => void;
  onProductRatingUpdated?: (productId: string, averageRating: number, reviewCount: number) => void;
  onDeleteProduct: (productId: string) => void;
  onResetDefaultProducts?: () => void;
  onBulkImportProducts?: (products: Product[], replaceExisting: boolean) => void;
  themeConfig?: ThemeConfig;
  onSaveTheme?: (updatedTheme: ThemeConfig) => void;
  onPersistFooter?: (
    updatedFooter: ThemeConfig['footer']
  ) => Promise<{ ok: boolean; error?: string; footerConfig?: ThemeConfig['footer'] }>;
  coupons?: Coupon[];
  onAddCoupon?: (newCoupon: Coupon) => void;
  onUpdateCoupon?: (updatedCoupon: Coupon) => void;
  onDeleteCoupon?: (code: string) => void;
  storefrontCart?: CartItem[];
  onSelectCategory?: (category: string) => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  onClose,
  orders: rawOrders,
  onUpdateOrderStatus,
  onUpdateOrder,
  onPosOrderCompleted,
  products: rawProducts,
  onAddNewProduct,
  onUpdateProduct,
  onProductRatingUpdated,
  onDeleteProduct,
  onResetDefaultProducts,
  onBulkImportProducts,
  themeConfig,
  onSaveTheme,
  onPersistFooter,
  coupons,
  onAddCoupon,
  onUpdateCoupon,
  onDeleteCoupon,
  storefrontCart = [],
  onSelectCategory
}) => {
  const orders = React.useMemo(
    () => (Array.isArray(rawOrders) ? rawOrders.filter((o): o is Order => Boolean(o && typeof o === 'object')) : []),
    [rawOrders]
  );
  const products = React.useMemo(
    () => (Array.isArray(rawProducts) ? rawProducts.filter((p): p is Product => Boolean(p && typeof p === 'object')) : []),
    [rawProducts]
  );

  // Authentication State (strictly in-memory + server session verification, never localStorage)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(getAdminToken()));

  const [adminUser, setAdminUser] = useState<string>(() => {
    const profile = getAdminProfile();
    return profile?.displayName || profile?.username || 'Super Admin';
  });

  useEffect(() => {
    const handleExpired = () => {
      setIsAuthenticated(false);
    };
    window.addEventListener(BX_ADMIN_SESSION_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(BX_ADMIN_SESSION_EXPIRED_EVENT, handleExpired);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchAdminMe()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.admin) {
          setIsAuthenticated(true);
          setAdminUser(res.admin.displayName || res.admin.username || 'Super Admin');
        } else if (!getAdminToken()) {
          setIsAuthenticated(false);
        }
      })
      .catch(() => {
        // leave current auth state unchanged on transient network failure
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Active Shopify Tab
  const [activeTab, setActiveTab] = useState<ShopifyNavTab>('home');
  const [draftFooter, setDraftFooter] = useState<ThemeConfig['footer']>(
    () => themeConfig?.footer || DEFAULT_THEME_CONFIG.footer
  );

  useEffect(() => {
    if (themeConfig?.footer) {
      setDraftFooter(themeConfig.footer);
    }
  }, [themeConfig?.footer, activeTab]);
  const [analyticsMode, setAnalyticsMode] = useState<'dashboard' | 'detailed' | 'suppliers'>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Editor mode: null when not editing, Product or 'new' when editing
  const [isEditorActive, setIsEditorActive] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Search & Filter state
  const [globalSearch, setGlobalSearch] = useState('');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderFilterStatus, setOrderFilterStatus] = useState<string>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState<Order | null>(null);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isDropshipModalOpen, setIsDropshipModalOpen] = useState(false);
  const [notificationToast, setNotificationToast] = useState<string | null>(null);
  const [abandonedCartsCount, setAbandonedCartsCount] = useState<number>(() => {
    return getStoredAbandonedCarts().filter((c) => c?.recoveryStatus === 'unrecovered').length;
  });
  const [unreadContactMessagesCount, setUnreadContactMessagesCount] = useState<number>(0);

  // Real-time Order Notification State
  const [adminNotifications, setAdminNotifications] = useState<AdminOrderNotification[]>(() =>
    getStoredAdminNotifications()
  );
  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState(false);
  const [liveNewOrderAlert, setLiveNewOrderAlert] = useState<AdminOrderNotification | null>(null);
  const [notifyCustomerOrder, setNotifyCustomerOrder] = useState<Order | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getNotificationSoundEnabled());
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const liveAlertTimerRef = useRef<number | null>(null);

  const unreadCount = adminNotifications.filter((n) => n && !n.read).length;
  const unreadOrderIds = new Set(
    adminNotifications.filter((n) => n && !n.read && n.orderId).map((n) => n.orderId)
  );

  // Configurable Low-Stock Alert Tracking
  const [lowStockThreshold, setLowStockThresholdState] = useState<number>(() =>
    getLowStockThreshold()
  );
  const [productThresholdsMap, setProductThresholdsMap] = useState<Record<string, number>>(() =>
    getProductLowStockThresholds()
  );

  useEffect(() => {
    const syncThresholds = () => {
      setLowStockThresholdState(getLowStockThreshold());
      setProductThresholdsMap(getProductLowStockThresholds());
    };
    window.addEventListener(BX_INVENTORY_THRESHOLD_EVENT, syncThresholds);
    window.addEventListener('storage', syncThresholds);
    return () => {
      window.removeEventListener(BX_INVENTORY_THRESHOLD_EVENT, syncThresholds);
      window.removeEventListener('storage', syncThresholds);
    };
  }, []);

  const [adminCollections, setAdminCollections] = useState<{ id: string; title: string; published?: boolean; status?: string }[]>(() => {
    try {
      const cached = localStorage.getItem('bx_collections');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    const refreshCols = () => {
      fetch('/api/collections', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (Array.isArray(data?.collections)) {
            setAdminCollections(data.collections);
          }
        })
        .catch(() => {});
    };
    const handleColsUpdate = (ev: Event) => {
      const customEv = ev as CustomEvent<{ collections?: any[] }>;
      if (Array.isArray(customEv?.detail?.collections)) {
        setAdminCollections(customEv.detail.collections);
      } else {
        refreshCols();
      }
    };
    if (isOpen && isAuthenticated) {
      refreshCols();
    }
    window.addEventListener('bx_collections_updated', handleColsUpdate);
    return () => {
      window.removeEventListener('bx_collections_updated', handleColsUpdate);
    };
  }, [isOpen, isAuthenticated]);

  const lowStockAlertSummary = getInventoryAlertSummary(
    products,
    lowStockThreshold,
    productThresholdsMap
  );

  const triggerLiveAlertBanner = (notif: AdminOrderNotification) => {
    setLiveNewOrderAlert(notif);
    playNewOrderChime();
    if (liveAlertTimerRef.current) {
      window.clearTimeout(liveAlertTimerRef.current);
    }
    liveAlertTimerRef.current = window.setTimeout(() => {
      setLiveNewOrderAlert(null);
    }, 12000);
  };

  useEffect(() => {
    const handleCartsUpdate = () => {
      setAbandonedCartsCount(
        getStoredAbandonedCarts().filter((c) => c?.recoveryStatus === 'unrecovered').length
      );
    };
    window.addEventListener('abandoned_carts_updated', handleCartsUpdate);
    return () => window.removeEventListener('abandoned_carts_updated', handleCartsUpdate);
  }, []);

  // Load unread customer contact messages count for sidebar badge
  useEffect(() => {
    if (!isOpen || !isAuthenticated) return;
    let active = true;
    const fetchUnreadMessages = async () => {
      try {
        const res = await adminFetch('/api/admin/cms/contact-submissions');
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.ok) {
          const list = Array.isArray(json.submissions)
            ? json.submissions
            : Array.isArray(json.data?.contactSubmissions)
            ? json.data.contactSubmissions
            : [];
          const count = list.filter((item: { status?: string }) => item.status === 'new').length;
          setUnreadContactMessagesCount(count);
        }
      } catch {
        // Ignore silent badge polling errors
      }
    };
    void fetchUnreadMessages();
    return () => {
      active = false;
    };
  }, [isOpen, isAuthenticated, activeTab]);

  // Sync incoming orders with persistent notification store
  useEffect(() => {
    const newlyDetected = syncNotificationsWithOrders(orders);
    setAdminNotifications(getStoredAdminNotifications());
    if (newlyDetected.length > 0 && isOpen && isAuthenticated) {
      triggerLiveAlertBanner(newlyDetected[0]);
    }
  }, [orders, isOpen, isAuthenticated]);

  // Listen for in-tab & cross-tab real-time order notifications
  useEffect(() => {
    const handleNotifStoreUpdate = () => {
      setAdminNotifications(getStoredAdminNotifications());
    };

    const handleNewOrderEvent = (e: Event) => {
      const customEv = e as CustomEvent<{ order: Order; notification: AdminOrderNotification }>;
      setAdminNotifications(getStoredAdminNotifications());
      if (customEv.detail?.notification && isOpen && isAuthenticated) {
        triggerLiveAlertBanner(customEv.detail.notification);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ADMIN_NOTIFICATIONS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setAdminNotifications(parsed);
            if (parsed.length > 0 && !parsed[0].read && isOpen && isAuthenticated) {
              triggerLiveAlertBanner(parsed[0]);
            }
          }
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener(BX_ADMIN_NOTIFICATIONS_EVENT, handleNotifStoreUpdate);
    window.addEventListener(BX_NEW_ORDER_EVENT, handleNewOrderEvent);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener(BX_ADMIN_NOTIFICATIONS_EVENT, handleNotifStoreUpdate);
      window.removeEventListener(BX_NEW_ORDER_EVENT, handleNewOrderEvent);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [isOpen, isAuthenticated]);

  // Close notification dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target as Node)) {
        setIsNotifDropdownOpen(false);
      }
    };
    if (isNotifDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isNotifDropdownOpen]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      playNewOrderChime();
    }
  };

  const handleOpenOrderFromNotification = (notif: AdminOrderNotification) => {
    markNotificationRead(notif.id);
    setAdminNotifications(getStoredAdminNotifications());
    setIsNotifDropdownOpen(false);
    setLiveNewOrderAlert(null);
    setIsEditorActive(false);
    setActiveTab('orders');
    setSelectedOrderId(notif.orderId);
  };

  const handleOpenNotifyModalFromAlert = (notif: AdminOrderNotification) => {
    markNotificationRead(notif.id);
    setAdminNotifications(getStoredAdminNotifications());
    setIsNotifDropdownOpen(false);
    setLiveNewOrderAlert(null);
    const matched = orders.find((o) => o.id === notif.orderId);
    if (matched) {
      setNotifyCustomerOrder(matched);
    } else {
      setActiveTab('orders');
      setSelectedOrderId(notif.orderId);
    }
  };

  const showToast = (msg: string) => {
    setNotificationToast(msg);
    setTimeout(() => {
      setNotificationToast(null);
    }, 3000);
  };

  const handleLoginSuccess = (name: string) => {
    setIsAuthenticated(true);
    setAdminUser(name);
    showToast('অ্যাডমিন প্যানেলে সফলভাবে লগইন হয়েছে!');
  };

  const handleLogout = async () => {
    await logoutAdmin();
    setIsAuthenticated(false);
    onClose();
    showToast('অ্যাডমিন প্যানেল থেকে সফলভাবে লগআউট হয়েছে এবং হোমপেজে ফিরে এসেছেন');
  };

  // Open editor for new product
  const handleOpenNewProductEditor = () => {
    setEditingProduct(null);
    setIsEditorActive(true);
  };

  // Open editor for editing product
  const handleOpenEditProductEditor = (product: Product) => {
    setEditingProduct(product);
    setIsEditorActive(true);
  };

  // Duplicate product
  const handleDuplicateProduct = (product: Product) => {
    const duplicated: Product = {
      ...product,
      id: `prod-${Date.now()}`,
      name: `${product.name} (Copy)`,
      banglaName: product.banglaName ? `${product.banglaName} (কপি)` : undefined,
      sku: `BX-CPY-${Math.floor(100 + Math.random() * 900)}`,
      soldCount: 0
    };
    onAddNewProduct(duplicated);
    showToast('প্রোডাক্ট সফলভাবে ডুপ্লিকেট করা হয়েছে!');
  };

  // Save from Shopify Product Editor
  const handleSaveFromEditor = (productToSave: Product) => {
    const prodUrl =
      productToSave.url ||
      generateProductUrl(productToSave.category, productToSave.slug || productToSave.name);

    const exists = products.some((p) => p.id === productToSave.id);

    if (editingProduct || exists) {
      onUpdateProduct(productToSave);
      showToast(`'${productToSave.name}' প্রোডাক্ট আপডেট সম্পন্ন! লিঙ্ক: ${prodUrl}`);
    } else {
      onAddNewProduct(productToSave);
      showToast(`নতুন প্রোডাক্ট '${productToSave.name}' তৈরি হয়েছে! লিঙ্ক: ${prodUrl}`);
    }
    setIsEditorActive(false);
    setEditingProduct(null);
    setActiveTab('products');
  };

  const handleBulkImport = (importedProducts: Product[], replaceExisting: boolean) => {
    if (onBulkImportProducts) {
      onBulkImportProducts(importedProducts, replaceExisting);
    } else {
      importedProducts.forEach((p) => onAddNewProduct(p));
    }
    showToast(`${importedProducts.length} টি প্রোডাক্ট সফলভাবে ইমপোর্ট সম্পন্ন হয়েছে!`);
    setActiveTab('products');
  };

  const handleUpdateProductStock = (productId: string, newStock: number) => {
    const prod = products.find((p) => p.id === productId);
    if (prod) {
      onUpdateProduct({
        ...prod,
        stockCount: newStock,
        inStock: newStock > 0
      });
    }
  };

  // Quick mark order as delivered
  const handleQuickMarkOrderDelivered = (ord: Order) => {
    const wasUnpaid = ord.paymentStatus !== 'paid';
    const updated: Order = {
      ...ord,
      status: 'delivered',
      paymentStatus: 'paid', // Cash on Delivery collected upon handover
      timeline: [
        {
          status: 'delivered',
          title: 'Order Delivered & Cash Collected',
          description: `Package successfully delivered to ${ord.customerName} via ${ord.courierName || 'Courier'}.${wasUnpaid ? ` Total ৳${ord.total.toLocaleString()}.00 collected via Cash on Delivery.` : ''}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          completed: true
        },
        ...ord.timeline
      ]
    };

    onUpdateOrderStatus(ord.id, 'delivered');
    if (onUpdateOrder) {
      onUpdateOrder(updated);
    }
    showToast(`অর্ডার #${ord.id.replace('#', '')} সফলভাবে Delivered হিসেবে চিহ্নিত হয়েছে!`);
  };

  // Filtered orders
  const filteredOrders = orders.filter((o) => {
    const q = orderSearchQuery.toLowerCase();
    const matchesSearch =
      (o.id || '').toLowerCase().includes(q) ||
      (o.customerName || '').toLowerCase().includes(q) ||
      (o.phone || '').includes(orderSearchQuery);

    if (orderFilterStatus === 'all') return matchesSearch;
    return matchesSearch && o.status === orderFilterStatus;
  });

  // Dynamic product category filter choices (from backend collections + any unlinked product categories)
  const productCategoryFilterOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    [...adminCollections]
      .filter((c) => c && c.title && c.published !== false && c.status !== 'archived')
      .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
      .forEach((c) => {
        map.set(c.title.trim().toLowerCase(), c.title);
      });
    products.forEach((p) => {
      if (p.category && p.category.trim()) {
        const key = p.category.trim().toLowerCase();
        if (!map.has(key)) map.set(key, p.category.trim());
      }
    });
    return Array.from(map.values());
  }, [adminCollections, products]);

  // Filtered products
  const filteredProducts = products.filter((p) => {
    const q = productSearchQuery.toLowerCase();
    const matchesSearch =
      (p.name || '').toLowerCase().includes(q) ||
      (p.banglaName && p.banglaName.toLowerCase().includes(q)) ||
      (p.sku || '').toLowerCase().includes(q) ||
      (p.brand || '').toLowerCase().includes(q);

    if (productCategoryFilter === 'all') return matchesSearch;
    if (productCategoryFilter === '__needs_review__') {
      return matchesSearch && Boolean(p.needsCollectionReview);
    }
    const targetLower = productCategoryFilter.toLowerCase();
    const matchesCat =
      (p.category || '').toLowerCase() === targetLower ||
      Boolean(p.collections?.some((c) => (c || '').toLowerCase() === targetLower));
    return matchesSearch && matchesCat;
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#f6f6f7] w-screen h-screen flex flex-col">
      <div
        className="bg-[#f6f6f7] w-full h-full flex flex-col relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toast Notification Banner */}
        {notificationToast && (
          <div className="fixed top-5 right-5 z-[65] bg-[#1a1a1a] text-white px-4 py-2.5 rounded-xl shadow-2xl border border-emerald-500/40 flex items-center gap-2.5 text-xs font-bold animate-in slide-in-from-top-3">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{notificationToast}</span>
          </div>
        )}

        {/* Real-Time New Order Alert Toast Card */}
        {isAuthenticated && liveNewOrderAlert && (
          <div className="fixed top-14 right-4 z-[64] w-[92vw] max-w-sm bg-[#1a1a1a] text-white rounded-2xl shadow-2xl border border-rose-500/50 p-4 animate-in slide-in-from-top-4 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <BellRing className="w-4.5 h-4.5 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      New Order
                    </span>
                    <span className="font-mono text-xs font-bold text-amber-300">
                      {String(liveNewOrderAlert.orderId || '').startsWith('#')
                        ? liveNewOrderAlert.orderId
                        : `#${liveNewOrderAlert.orderId || ''}`}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-white truncate mt-1">
                    {liveNewOrderAlert.customerName || 'Customer'} • {liveNewOrderAlert.phone || ''}
                  </p>
                  <p className="text-[11px] text-gray-300 mt-0.5">
                    {liveNewOrderAlert.itemsCount || 0} item{(liveNewOrderAlert.itemsCount || 0) > 1 ? 's' : ''} •{' '}
                    <span className="font-mono font-bold text-emerald-300">
                      ৳{(Number(liveNewOrderAlert.total) || 0).toLocaleString()}
                    </span>{' '}
                    ({liveNewOrderAlert.paymentMethod || 'COD'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLiveNewOrderAlert(null)}
                className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenOrderFromNotification(liveNewOrderAlert)}
                className="flex-1 py-1.5 px-3 rounded-lg bg-white text-gray-900 hover:bg-gray-100 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Order</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenNotifyModalFromAlert(liveNewOrderAlert)}
                className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send SMS / Email</span>
              </button>
            </div>
          </div>
        )}

        {/* IF NOT AUTHENTICATED: SHOW ID & PASSWORD LOGIN FORM */}
        {!isAuthenticated ? (
          <div className="p-6 sm:p-12 flex items-center justify-center min-h-[500px] h-full">
            <AdminLogin onLoginSuccess={handleLoginSuccess} onClose={onClose} />
          </div>
        ) : (
          /* IF AUTHENTICATED: FULL SHOPIFY POLARIS ADMIN SUITE */
          <>
            {/* Top Polaris Navigation Bar */}
            <header className="h-12 bg-[#1a1a1a] text-white px-3 sm:px-4 flex items-center justify-between gap-3 border-b border-[#303030] shrink-0 z-40">
              {/* Left: Mobile Toggle & Shopify Brand */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 md:hidden"
                  title="Toggle Menu"
                >
                  <Menu className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-2 select-none">
                  {/* Shop Admin Panel Logo & Wordmark */}
                  <div className="w-7 h-7 rounded-md bg-rose-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                    <Store className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-sm sm:text-base tracking-tight text-white flex items-center font-sans">
                    Shop Admin Panel
                  </span>
                </div>
              </div>

              {/* Center: Global Search Bar matching screenshot with CTRL K */}
              <div className="relative flex-1 max-w-xl mx-auto hidden sm:block">
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    if (e.target.value) {
                      setProductSearchQuery(e.target.value);
                      setOrderSearchQuery(e.target.value);
                    }
                  }}
                  placeholder="Search"
                  className="w-full bg-[#303030] text-gray-200 text-xs pl-8 pr-20 py-1.5 rounded-lg border border-[#404040] focus:border-gray-400 focus:bg-[#383838] outline-hidden transition-colors placeholder:text-gray-400"
                />
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <span className="text-[10px] font-mono font-bold text-gray-400 bg-[#242424] px-1.5 py-0.5 rounded border border-gray-700">
                    CTRL
                  </span>
                  <span className="text-[10px] font-mono font-bold text-gray-400 bg-[#242424] px-1.5 py-0.5 rounded border border-gray-700">
                    K
                  </span>
                </div>
              </div>

              {/* Right: Quick Actions, Notification Bell, User Account pill */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('sidekick_google')}
                  className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors"
                  title="Shopify Sidekick AI"
                >
                  <Sparkles className="w-4 h-4" />
                </button>

                {/* Real-Time Order Notifications Bell + Dropdown */}
                <div ref={notifDropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setIsNotifDropdownOpen((prev) => !prev)}
                    className={`p-1.5 rounded-lg transition-colors relative cursor-pointer ${
                      isNotifDropdownOpen
                        ? 'bg-white/15 text-white'
                        : unreadCount > 0
                        ? 'text-white bg-white/10 hover:bg-white/20'
                        : 'text-gray-400 hover:text-white hover:bg-white/10'
                    }`}
                    title={
                      unreadCount > 0
                        ? `${unreadCount} unread order notification${unreadCount > 1 ? 's' : ''}`
                        : 'Order Notifications'
                    }
                  >
                    {unreadCount > 0 ? (
                      <BellRing className="w-4 h-4 text-amber-300" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                    {unreadCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center border-2 border-[#1a1a1a] shadow-xs">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {isNotifDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white text-gray-900 rounded-2xl shadow-2xl border border-gray-200 overflow-hidden z-[75] animate-in fade-in slide-in-from-top-2 duration-150">
                      <div className="bg-[#1a1a1a] text-white px-4 py-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <BellRing className="w-4 h-4 text-amber-300" />
                          <span className="text-xs font-bold">Order Notifications</span>
                          {unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                              {unreadCount} new
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleToggleSound}
                            className="p-1 rounded hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer"
                            title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
                          >
                            {soundEnabled ? (
                              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <VolumeX className="w-3.5 h-3.5 text-gray-400" />
                            )}
                          </button>
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                markAllNotificationsRead();
                                setAdminNotifications(getStoredAdminNotifications());
                              }}
                              className="px-2 py-1 rounded text-[10.5px] font-semibold bg-white/10 hover:bg-white/20 text-gray-200 flex items-center gap-1 transition-colors cursor-pointer"
                              title="Mark all as read"
                            >
                              <CheckCheck className="w-3 h-3" />
                              <span>Mark read</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setIsNotifDropdownOpen(false)}
                            className="p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                            title="Close"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
                        {adminNotifications.length === 0 ? (
                          <div className="p-8 text-center text-gray-400 space-y-2">
                            <Bell className="w-8 h-8 mx-auto text-gray-300" />
                            <p className="text-xs font-semibold text-gray-600">
                              No new order alerts yet
                            </p>
                            <p className="text-[11px] text-gray-400">
                              Real-time alerts appear here automatically whenever a customer places a new order.
                            </p>
                          </div>
                        ) : (
                          adminNotifications.map((notif) => (
                            <div
                              key={notif.id}
                              className={`p-3.5 transition-colors ${
                                !notif.read
                                  ? 'bg-rose-50/50 border-l-4 border-l-rose-500'
                                  : 'bg-white hover:bg-gray-50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {!notif.read && (
                                      <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                                    )}
                                    <span className="font-mono font-bold text-xs text-blue-700">
                                      {String(notif.orderId || '').startsWith('#') ? notif.orderId : `#${notif.orderId || ''}`}
                                    </span>
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                                      ৳{(Number(notif.total) || 0).toLocaleString()}
                                    </span>
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold">
                                      {notif.paymentMethod || 'COD'}
                                    </span>
                                  </div>
                                  <p className="text-xs font-bold text-gray-900 mt-1 truncate">
                                    {notif.customerName || 'Customer'}
                                  </p>
                                  <p className="text-[11px] text-gray-500 font-mono">
                                    {notif.phone || ''} • {notif.itemsCount || 0} item{(notif.itemsCount || 0) > 1 ? 's' : ''}
                                  </p>
                                </div>
                                <span className="text-[10px] font-mono text-gray-400 shrink-0">
                                  {notif.createdAt}
                                </span>
                              </div>

                              <div className="mt-2.5 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenOrderFromNotification(notif)}
                                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-gray-900 hover:bg-black text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View Order</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenNotifyModalFromAlert(notif)}
                                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>SMS / Email</span>
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      {adminNotifications.length > 0 && (
                        <div className="bg-gray-50 px-3.5 py-2 border-t border-gray-200 flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setIsNotifDropdownOpen(false);
                              setIsEditorActive(false);
                              setSelectedOrderId(null);
                              setActiveTab('orders');
                            }}
                            className="font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            View all orders ({orders.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearAllNotifications();
                              setAdminNotifications([]);
                            }}
                            className="text-gray-500 hover:text-rose-600 font-semibold cursor-pointer"
                          >
                            Clear history
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* View Store (Website Homepage) */}
                <button
                  type="button"
                  onClick={onClose}
                  className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#262626] hover:bg-[#333] text-gray-300 hover:text-white border border-[#383838] text-xs font-semibold transition-colors cursor-pointer"
                  title="ওয়েবসাইটের হোমপেজে যান (View Store)"
                >
                  <Store className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden md:inline">View Store</span>
                </button>

                {/* Account Pill showing current admin */}
                <div
                  className="flex items-center gap-2 bg-[#262626] hover:bg-[#333] px-2.5 py-1 rounded-lg text-xs cursor-pointer border border-[#383838]"
                  title={`Logged in as ${adminUser}`}
                >
                  <div className="w-5 h-5 rounded-full bg-cyan-400 text-slate-950 font-black flex items-center justify-center text-[9px] tracking-tight">
                    BX
                  </div>
                  <span className="text-gray-200 font-semibold text-xs tracking-tight">
                    {adminUser.split(' ')[0] || 'AdminBX'}
                  </span>
                </div>

                {/* Dedicated Logout Option: returns to website homepage */}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-bold transition-all cursor-pointer shadow-xs"
                  title="লগআউট করে ওয়েবসাইটের হোমপেজে ফিরে যান"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                  title="Close to Store Homepage"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Main Body: Left Shopify Sidebar + Right Content Area */}
            <div className="flex-1 flex overflow-hidden relative">
              {/* The Exact Shopify Left Sidebar */}
              <ShopifySidebar
                activeTab={activeTab}
                onSelectTab={(tab) => {
                  setIsEditorActive(false);
                  setActiveTab(tab);
                }}
                ordersCount={orders.length}
                unreadOrdersCount={unreadCount}
                productsCount={products.length}
                lowStockCount={lowStockAlertSummary.totalAlerts}
                abandonedCount={abandonedCartsCount}
                unreadMessagesCount={unreadContactMessagesCount}
                isMobileOpen={isMobileSidebarOpen}
                onCloseMobile={() => setIsMobileSidebarOpen(false)}
                onLogout={handleLogout}
              />

              {/* Main Content View Container */}
              <main className="flex-1 overflow-y-auto p-3 sm:p-5 lg:p-6 bg-[#f6f6f7]">
                {/* VIEW A: FULL SHOPIFY PRODUCT EDITOR */}
                {isEditorActive ? (
                  <ShopifyProductEditor
                    key={editingProduct?.id || 'new-product'}
                    initialProduct={editingProduct}
                    onSave={handleSaveFromEditor}
                    onUpdateProduct={onUpdateProduct}
                    onCancel={() => {
                      setIsEditorActive(false);
                      setEditingProduct(null);
                      setActiveTab('products');
                    }}
                    allProducts={products}
                    themeConfig={themeConfig}
                    onSaveTheme={onSaveTheme}
                    showToast={showToast}
                  />
                ) : (
                  <>
                    {/* VIEW 1: HOME */}
                    {activeTab === 'home' && (
                      <ShopifyHomeView
                        orders={orders}
                        products={products}
                        onNavigate={(tab) => setActiveTab(tab)}
                        onOpenNewProduct={handleOpenNewProductEditor}
                        onSelectOrder={(orderId) => {
                          setSelectedOrderId(orderId);
                          setActiveTab('orders');
                        }}
                      />
                    )}

                    {/* VIEW 2: ORDERS */}
                    {activeTab === 'orders' && (
                      selectedOrderId && orders.find((o) => o.id === selectedOrderId) ? (
                        <ShopifyOrderDetailView
                          order={orders.find((o) => o.id === selectedOrderId)!}
                          onBack={() => setSelectedOrderId(null)}
                          onUpdateOrderStatus={onUpdateOrderStatus}
                          onUpdateOrder={onUpdateOrder}
                          showToast={showToast}
                        />
                      ) : (
                      <div className="space-y-4 max-w-6xl mx-auto">
                        {/* Top Sub-Navigation Bar Matching Image 1 */}
                        <div className="bg-white p-3 sm:p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-semibold scrollbar-none pb-1 md:pb-0">
                            <button
                              type="button"
                              onClick={() => setActiveTab('orders')}
                              className="px-3.5 py-2 rounded-lg bg-gray-900 text-white font-bold whitespace-nowrap shadow-xs"
                            >
                              Orders ({orders.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('abandoned_checkouts')}
                              className="px-3.5 py-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors whitespace-nowrap"
                            >
                              Incomplete Orders
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('courier_integration')}
                              className="px-3.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 transition-colors whitespace-nowrap flex items-center gap-1.5 font-bold"
                            >
                              <Truck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Courier Integration</span>
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('courier_integration')}
                              className="px-3.5 py-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors whitespace-nowrap flex items-center gap-1.5"
                            >
                              <span>Shipping Label & Invoice</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('courier_integration')}
                              className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 transition-colors whitespace-nowrap flex items-center gap-1.5 font-bold"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Check Customer (Fraud Check)</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                showToast('SteadFast, Pathao ও Redx এর সাথে অর্ডার সিঙ্ক সম্পন্ন হয়েছে');
                              }}
                              className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                              title="Sync with courier APIs"
                            >
                              <RefreshCw className="w-3 h-3 text-gray-500" />
                              <span>Sync Orders</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setActiveTab('courier_integration')}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                            >
                              <Truck className="w-3 h-3 text-white" />
                              <span>Bulk Assign to Courier</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-xs">
                          <div>
                            <div className="flex items-center gap-2">
                              <h1 className="text-lg font-bold text-gray-900">All Orders</h1>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-800">
                                {orders.length} Total
                              </span>
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">
                              Manage order verification, cash on delivery confirmations, and automated courier dispatches.
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-rose-600 bg-rose-50 px-3 py-1.5 rounded-lg border border-rose-100">
                              Total: ৳{orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {/* Search & Filter Bar */}
                        <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
                          <div className="relative w-full sm:w-80">
                            <input
                              type="text"
                              value={orderSearchQuery}
                              onChange={(e) => setOrderSearchQuery(e.target.value)}
                              placeholder="Search by Order ID, customer phone or name..."
                              className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-gray-900"
                            />
                            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          </div>

                          <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs overflow-x-auto pb-1 max-w-full">
                            <span className="text-gray-500 font-medium">Status:</span>
                            {['all', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setOrderFilterStatus(st)}
                                  className={`px-2.5 py-1 rounded-md capitalize font-medium whitespace-nowrap transition-colors ${
                                    orderFilterStatus === st
                                      ? 'bg-gray-900 text-white'
                                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                  }`}
                                >
                                  {st}
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {/* Orders Table */}
                        <div className="border border-gray-200 rounded-xl overflow-x-auto shadow-xs bg-white">
                          <table className="w-full text-left text-xs text-gray-600">
                            <thead className="bg-gray-50 text-gray-700 font-bold border-b border-gray-200 uppercase text-[10.5px]">
                              <tr>
                                <th className="p-3.5">Order & Time</th>
                                <th className="p-3.5">Customer details</th>
                                <th className="p-3.5">Items</th>
                                <th className="p-3.5">Total bill</th>
                                <th className="p-3.5">Payment</th>
                                <th className="p-3.5">Courier</th>
                                <th className="p-3.5">Fulfillment Status</th>
                                <th className="p-3.5 text-center">মানি রিসিট</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 font-medium">
                              {filteredOrders.length === 0 ? (
                                <tr>
                                  <td colSpan={8} className="p-8 text-center text-gray-400">
                                    No orders found matching this filter
                                  </td>
                                </tr>
                              ) : (
                                filteredOrders.map((ord) => (
                                  <tr
                                    key={ord.id}
                                    className={`hover:bg-gray-50/80 transition-colors ${
                                      unreadOrderIds.has(ord.id) ? 'bg-rose-50/30' : ''
                                    }`}
                                  >
                                    <td className="p-3.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedOrderId(ord.id)}
                                          className="font-bold font-mono text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1.5 cursor-pointer text-left group"
                                          title="অর্ডার ডিটেইলস দেখুন"
                                        >
                                          <span>{String(ord.id || '').startsWith('#') ? ord.id : `#${ord.id || ''}`}</span>
                                          <ExternalLink className="w-3 h-3 text-blue-500 opacity-60 group-hover:opacity-100 transition-opacity" />
                                        </button>
                                        {unreadOrderIds.has(ord.id) && (
                                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-rose-600 text-white uppercase tracking-wider">
                                            NEW
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-gray-400 block mt-0.5">{ord.createdAt}</span>
                                    </td>

                                    <td className="p-3.5">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedOrderId(ord.id)}
                                        className="font-bold text-gray-900 hover:text-blue-600 hover:underline block text-left cursor-pointer"
                                        title="অর্ডার ডিটেইলস দেখুন"
                                      >
                                        {ord.customerName || 'Customer'}
                                      </button>
                                      <span className="font-mono text-[11px] text-gray-500 block">{ord.phone || ''}</span>
                                      <span className="text-[10.5px] text-gray-400 block truncate max-w-[150px]">
                                        {ord.address || ''}
                                      </span>
                                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                                        {ord.customerId || ord.customerType === 'registered' ? (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-[#006B3C] border border-emerald-200 text-[9.5px] font-bold">
                                            Registered
                                            {ord.customerId ? (
                                              <span className="font-mono">{ord.customerId}</span>
                                            ) : null}
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[9.5px] font-bold">
                                            Guest
                                          </span>
                                        )}
                                        {ord.registeredCustomerName &&
                                          ord.registeredCustomerName.trim().toLowerCase() !==
                                            (ord.customerName || '').trim().toLowerCase() && (
                                            <span className="text-[9.5px] text-gray-500 truncate max-w-[130px]">
                                              Acct: {ord.registeredCustomerName}
                                            </span>
                                          )}
                                      </div>
                                    </td>

                                    <td className="p-3.5">
                                      <span className="font-semibold text-gray-800 block">
                                        {Array.isArray(ord.items) ? ord.items.length : 0} items
                                      </span>
                                      <span className="text-[10px] text-gray-400 truncate block max-w-[140px]">
                                        {Array.isArray(ord.items) ? ord.items[0]?.name : ''}
                                      </span>
                                    </td>

                                    <td className="p-3.5 font-bold font-mono text-rose-600">
                                      ৳{(Number(ord.total) || 0).toLocaleString()}
                                    </td>

                                    <td className="p-3.5">
                                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-gray-100 text-gray-800 block w-fit">
                                        {ord.paymentMethod || 'cod'}
                                      </span>
                                      <span
                                        className={`text-[10px] ${
                                          ord.paymentStatus === 'paid' ? 'text-emerald-600' : 'text-amber-600'
                                        }`}
                                      >
                                        {ord.paymentStatus === 'paid' ? 'Paid' : 'COD (Pending)'}
                                      </span>
                                    </td>

                                    <td className="p-3.5">
                                      <span className="text-gray-900 font-medium block">
                                        {ord.courierName || 'Steadfast Courier'}
                                      </span>
                                      {ord.trackingNumber && (
                                        <span className="text-[10px] font-mono text-slate-400">
                                          {ord.trackingNumber}
                                        </span>
                                      )}
                                    </td>

                                    <td className="p-3.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <select
                                          value={ord.status}
                                          onChange={(e) =>
                                            onUpdateOrderStatus(ord.id, e.target.value as OrderStatus)
                                          }
                                          className="text-xs font-bold px-2 py-1.5 rounded-lg border border-gray-300 bg-white shadow-xs outline-none focus:border-gray-900 cursor-pointer"
                                        >
                                          <option value="pending">Pending (অপেক্ষমান)</option>
                                          <option value="confirmed">Confirmed (নিশ্চিত)</option>
                                          <option value="processing">Processing (প্যাকিং)</option>
                                          <option value="shipped">Shipped (কুরিয়ারে)</option>
                                          <option value="delivered">Delivered (ডেলিভার্ড)</option>
                                          <option value="cancelled">Cancelled (বাতিল)</option>
                                        </select>

                                        {ord.status !== 'delivered' ? (
                                          <button
                                            type="button"
                                            onClick={() => handleQuickMarkOrderDelivered(ord)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-300 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                                            title="Mark as Delivered"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Mark Delivered</span>
                                          </button>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                            <Check className="w-3 h-3 text-emerald-700" />
                                            <span>Delivered</span>
                                          </span>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => setNotifyCustomerOrder(ord)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
                                          title="গ্রাহককে Email বা SMS স্ট্যাটাস আপডেট পাঠান"
                                        >
                                          <Send className="w-3 h-3 text-blue-600" />
                                          <span>Notify</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setSelectedOrderId(ord.id)}
                                          className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 border border-gray-200 transition-colors cursor-pointer shrink-0"
                                          title="Shopify Order Details দেখুন"
                                        >
                                          <ExternalLink className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>

                                    <td className="p-3.5 text-center">
                                      <button
                                        type="button"
                                        onClick={() => setViewingReceiptOrder(ord)}
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all shadow-2xs cursor-pointer group whitespace-nowrap"
                                        title="মানি রিসিট ও ক্যাশ মেমো দেখুন এবং প্রিন্ট করুন"
                                      >
                                        <Printer className="w-3.5 h-3.5 text-emerald-700 group-hover:scale-110 transition-transform" />
                                        <span>রিসিট</span>
                                      </button>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}

                    {/* VIEW: ABANDONED CHECKOUTS RECOVERY */}
                    {activeTab === 'abandoned_checkouts' && (
                      <ShopifyAbandonedCheckoutsView
                        onAddCoupon={onAddCoupon}
                        showToast={showToast}
                        storefrontCart={storefrontCart}
                      />
                    )}

                    {/* VIEW 3: PRODUCTS */}
                    {activeTab === 'products' && (
                      <div className="space-y-4 max-w-6xl mx-auto">
                        {/* Header Controls */}
                        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                          <div>
                            <div className="flex items-center gap-2">
                              <h1 className="text-lg font-bold text-gray-900">Products Catalog</h1>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-800">
                                {products.length} Products
                              </span>
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">
                              Add, edit, manage variants, and sync inventory across sales channels.
                            </p>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
                            {onResetDefaultProducts && (
                              <button
                                type="button"
                                onClick={() => {
                                  onResetDefaultProducts();
                                  showToast('ডিফল্ট ডেটা রিস্টোর হয়েছে!');
                                }}
                                className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:text-gray-900 text-xs font-semibold"
                              >
                                Reset Demo Data
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setIsDropshipModalOpen(true)}
                              className="px-3.5 py-1.5 bg-gradient-to-r from-rose-600 via-orange-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                              title="Import from AliExpress, 1688, Alibaba, CJ, Taobao"
                            >
                              <DownloadCloud className="w-3.5 h-3.5 text-white" />
                              <span>Dropship Import</span>
                              <span className="text-[9px] bg-black/20 text-white px-1.5 py-0.2 rounded font-bold">5 Sites</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setIsBulkImportOpen(true)}
                              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>Bulk CSV</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleOpenNewProductEditor}
                              className="px-4 py-1.5 bg-[#1a1a1a] hover:bg-[#303030] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5 text-amber-300" />
                              <span>Add product</span>
                            </button>
                          </div>
                        </div>

                        {/* Search and Category Filter */}
                        <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
                          <div className="relative w-full sm:w-80">
                            <input
                              type="text"
                              value={productSearchQuery}
                              onChange={(e) => setProductSearchQuery(e.target.value)}
                              placeholder="Search product by title, SKU or brand..."
                              className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-gray-900"
                            />
                            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          </div>

                          <select
                            value={productCategoryFilter}
                            onChange={(e) => setProductCategoryFilter(e.target.value)}
                            className="px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:border-gray-900"
                          >
                            <option value="all">All Categories</option>
                            {products.some((p) => p.needsCollectionReview) && (
                              <option value="__needs_review__">Needs Category Review</option>
                            )}
                            {productCategoryFilterOptions.map((catTitle) => (
                              <option key={catTitle} value={catTitle}>
                                {catTitle}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Products Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                          {filteredProducts.map((p) => {
                            const specsCount = p.specifications ? Object.keys(p.specifications).length : 0;
                            const isOut = isProductOutOfStock(p);
                            const isLow = isProductLowStock(p, lowStockThreshold, productThresholdsMap);
                            return (
                              <div
                                key={p.id}
                                className={`rounded-xl border p-3.5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-3 ${
                                  isOut
                                    ? 'bg-rose-50/40 border-rose-300'
                                    : isLow
                                    ? 'bg-amber-50/45 border-amber-300'
                                    : 'bg-white border-gray-200'
                                }`}
                              >
                                <div className="flex gap-3">
                                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 border border-gray-200 shrink-0 relative">
                                    <img
                                      src={getPrimaryProductImage(p)}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      onError={(e) => handleImgErrorWithFallbacks(e, resolveProductImageCandidates(p))}
                                      className="w-full h-full object-cover"
                                    />
                                    {p.discountPercent > 0 && (
                                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-600 text-white">
                                        -{p.discountPercent}%
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 truncate">
                                        {p.category || 'Uncategorized'}
                                      </span>
                                      <div className="flex items-center gap-1 shrink-0">
                                        {p.needsCollectionReview && (
                                          <span
                                            className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
                                            title="Assigned collection was deleted, archived, or unlinked"
                                          >
                                            Review Category
                                          </span>
                                        )}
                                        <span
                                          className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                                            isOut
                                              ? 'bg-rose-100 text-rose-800'
                                              : isLow
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-emerald-100 text-emerald-800'
                                          }`}
                                        >
                                          {isOut ? 'Out of stock' : isLow ? 'Low stock' : 'Active'}
                                        </span>
                                      </div>
                                    </div>

                                    <h4 className="text-xs font-bold text-gray-900 truncate mt-0.5" title={p.name}>
                                      {p.name}
                                    </h4>

                                    {p.dropship && (
                                      <div className="flex items-center gap-1 mt-0.5">
                                        <span className="text-[9.5px] px-1.5 py-0.2 rounded font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                          Dropship: {p.dropship.platform}
                                        </span>
                                        <span className="text-[9.5px] text-gray-400 font-mono">
                                          ({p.dropship.sourceCurrency} {p.dropship.sourcePrice})
                                        </span>
                                      </div>
                                    )}

                                    {p.banglaName && (
                                      <p className="text-[11px] text-gray-500 truncate">{p.banglaName}</p>
                                    )}

                                    <div className="flex items-center gap-2 mt-1.5">
                                      <span className="text-xs font-bold font-mono text-gray-900">
                                        ৳{(Number(p.price) || 0).toLocaleString()}
                                      </span>
                                      {(Number(p.originalPrice) || 0) > (Number(p.price) || 0) && (
                                        <span className="text-[10.5px] font-mono text-gray-400 line-through">
                                          ৳{(Number(p.originalPrice) || 0).toLocaleString()}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-2 text-[10.5px] text-gray-600">
                                  <div className="flex items-center gap-1 truncate">
                                    <Sliders className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                                    <span className="truncate">{specsCount} specifications</span>
                                  </div>
                                  <div className="flex items-center gap-1 truncate">
                                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span className="truncate">{p.warranty || 'Warranty provided'}</span>
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-1.5">
                                  <span
                                    className={`text-[11px] font-mono inline-flex items-center gap-1 ${
                                      isOut
                                        ? 'text-rose-700 font-bold'
                                        : isLow
                                        ? 'text-amber-800 font-bold'
                                        : 'text-gray-500'
                                    }`}
                                  >
                                    {(isOut || isLow) && <AlertTriangle className="w-3 h-3 shrink-0" />}
                                    <span>Stock: {p.stockCount}</span>
                                  </span>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateProduct(p)}
                                      className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-gray-900 hover:bg-gray-50 transition-colors"
                                      title="Duplicate"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteProduct(p.id);
                                        showToast(`Product '${p.name}' deleted!`);
                                      }}
                                      className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      title="Delete"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditProductEditor(p)}
                                      className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                                    >
                                      <Edit className="w-3 h-3 text-amber-300" />
                                      <span>Edit (Product)</span>
                                    </button>
                                  </div>
                                </div>

                                {/* Generated Product Link Bar */}
                                {(() => {
                                  const cardUrl =
                                    p.url && !p.url.includes('#')
                                      ? p.url
                                      : generateProductUrl(p.category, p.slug || p.name);
                                  return (
                                    <div className="pt-1.5 border-t border-gray-100 flex items-center justify-between gap-1 text-[10px] bg-gray-50 -mx-3.5 -mb-3.5 px-3 py-1.5 rounded-b-xl border-b border-gray-200/60">
                                      <div className="flex items-center gap-1 min-w-0 text-emerald-800 font-mono truncate">
                                        <span className="text-gray-400 select-none">URL:</span>
                                        <span className="truncate hover:underline" title={cardUrl}>
                                          {cardUrl}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (navigator.clipboard) {
                                            navigator.clipboard.writeText(cardUrl);
                                            showToast('প্রোডাক্ট লিঙ্ক কপি করা হয়েছে!');
                                          }
                                        }}
                                        className="p-1 text-gray-500 hover:text-emerald-700 hover:bg-emerald-100 rounded transition-colors shrink-0"
                                        title="কপি করুন"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                    </div>
                                  );
                                })()}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* SUB-VIEW: COLLECTIONS */}
                    {activeTab === 'collections' && (
                      <ShopifyCollectionsView
                        products={products}
                        onUpdateProduct={onUpdateProduct}
                        themeConfig={themeConfig}
                        onSaveTheme={onSaveTheme}
                        showToast={showToast}
                        onOpenStorefrontCategory={(cat) => {
                          onClose();
                          if (onSelectCategory) {
                            onSelectCategory(cat);
                          }
                        }}
                      />
                    )}

                    {/* SUB-VIEW: INVENTORY */}
                    {activeTab === 'inventory' && (
                      <ShopifyInventoryView
                        products={products}
                        onUpdateProductStock={handleUpdateProductStock}
                        showToast={showToast}
                      />
                    )}

                    {/* SUB-VIEW: PURCHASE ORDERS */}
                    {activeTab === 'purchase_orders' && (
                      <ShopifyPurchaseOrdersView
                        products={products}
                        onUpdateProductStock={handleUpdateProductStock}
                        showToast={showToast}
                      />
                    )}

                    {/* SUB-VIEW: TRANSFERS */}
                    {activeTab === 'transfers' && (
                      <ShopifyTransfersView
                        products={products}
                        showToast={showToast}
                      />
                    )}

                    {/* SUB-VIEW: GIFT CARDS */}
                    {activeTab === 'gift_cards' && (
                      <ShopifyGiftCardsView
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW 4: CUSTOMER MANAGEMENT HUB */}
                    {(activeTab === 'customer_dashboard' ||
                      activeTab === 'customers' ||
                      activeTab === 'customers_verified' ||
                      activeTab === 'customers_unverified' ||
                      activeTab === 'customers_active' ||
                      activeTab === 'customers_suspended' ||
                      activeTab === 'customer_activity' ||
                      activeTab === 'customer_reports') && (
                      <CustomerManagementHub
                        activeSubmenu={activeTab}
                        onSelectSubmenu={setActiveTab}
                        products={products}
                        onOpenOrder={(orderId) => {
                          setSelectedOrderId(orderId);
                          setActiveTab('orders');
                        }}
                        showToast={showToast}
                      />
                    )}

                    {/* SUB-VIEW: CUSTOMER REVIEWS MODERATION */}
                    {activeTab === 'customer_reviews' && (
                      <AdminReviewsView
                        showToast={showToast}
                        onStatsChanged={(stats) => {
                          onProductRatingUpdated?.(
                            stats.productId,
                            stats.averageRating,
                            stats.totalReviews
                          );
                        }}
                        onOpenOrder={(orderId) => {
                          setSelectedOrderId(orderId);
                          setActiveTab('orders');
                        }}
                      />
                    )}

                    {/* VIEW 5: GROWTH */}
                    {activeTab === 'growth' && <ShopifyGrowthView showToast={showToast} />}

                    {/* VIEW 6: DISCOUNTS */}
                    {activeTab === 'discounts' && (
                      <ShopifyDiscountsView
                        coupons={coupons}
                        onAddCoupon={onAddCoupon}
                        onUpdateCoupon={onUpdateCoupon}
                        onDeleteCoupon={onDeleteCoupon}
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW 7: CONTENT */}
                    {activeTab === 'content' && <ShopifyContentView showToast={showToast} />}

                    {/* VIEW 8: MARKETS */}
                    {activeTab === 'markets' && <ShopifyMarketsView showToast={showToast} />}

                    {/* VIEW 9: ORDER ANALYTICS */}
                    {activeTab === 'analytics' && (
                      <div className="space-y-4">
                        <div className="px-4 sm:px-6 pt-4">
                          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm">
                            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                              <button
                                type="button"
                                onClick={() => setAnalyticsMode('dashboard')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                                  analyticsMode === 'dashboard'
                                    ? 'bg-[#006B3C] text-white shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Recharts Dashboard
                              </button>
                              <button
                                type="button"
                                onClick={() => setAnalyticsMode('detailed')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                                  analyticsMode === 'detailed'
                                    ? 'bg-[#006B3C] text-white shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Full Order Analytics & Exports
                              </button>
                              <button
                                type="button"
                                onClick={() => setAnalyticsMode('suppliers')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                                  analyticsMode === 'suppliers'
                                    ? 'bg-[#006B3C] text-white shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Supplier Analytics
                              </button>
                            </div>
                            <span className="text-xs text-slate-500">
                              {analyticsMode === 'dashboard'
                                ? 'Daily volume, revenue trend, top products & payment distribution'
                                : analyticsMode === 'suppliers'
                                ? 'Dropshipping supplier orders, pending POs & supplier profitability'
                                : 'Multi-filter KPIs, cohort metrics & Excel/CSV reporting'}
                            </span>
                          </div>
                        </div>

                        {analyticsMode === 'dashboard' ? (
                          <AnalyticsDashboard
                            orders={orders}
                            products={products}
                            onSelectOrder={(orderId) => {
                              setSelectedOrderId(orderId);
                              setActiveTab('orders');
                            }}
                            onOpenDetailedAnalytics={() => setAnalyticsMode('detailed')}
                            showToast={showToast}
                          />
                        ) : analyticsMode === 'suppliers' ? (
                          <div className="px-4 sm:px-6 pb-8 max-w-7xl mx-auto">
                            <SupplierAnalyticsDashboard
                              orders={orders}
                              products={products}
                              onNavigateToSupplierOrders={() => setActiveTab('dropship_orders')}
                              showToast={showToast}
                            />
                          </div>
                        ) : (
                          <ShopifyAnalyticsView
                            orders={orders}
                            products={products}
                            onSelectOrder={(orderId) => {
                              setSelectedOrderId(orderId);
                              setActiveTab('orders');
                            }}
                            showToast={showToast}
                          />
                        )}
                      </div>
                    )}

                    {/* VIEW 10: SALES CHANNELS */}
                    {activeTab === 'sales_online_store' && (
                      <ShopifySalesChannelsView
                        channelType="online_store"
                        products={products}
                        onOpenStorefront={onClose}
                        onOpenThemeCustomizer={() => setActiveTab('theme_customizer')}
                        onOpenFooterEditor={() => setActiveTab('footer_settings')}
                        onOpenSEOGenerator={() => setActiveTab('seo_generator')}
                      />
                    )}
                    {activeTab === 'theme_customizer' && (
                      <div className="fixed inset-0 z-50 bg-white">
                        <ShopifyThemeCustomizer
                          initialTheme={themeConfig || DEFAULT_THEME_CONFIG}
                          products={products}
                          onSaveTheme={(updatedTheme) => {
                            if (onSaveTheme) {
                              onSaveTheme(updatedTheme);
                            }
                            showToast('থিম কনফিগারেশন সেভ ও লাইভ আপডেট সম্পন্ন হয়েছে!');
                          }}
                          onExit={() => setActiveTab('sales_online_store')}
                          onOpenLiveStore={onClose}
                        />
                      </div>
                    )}
                    {activeTab === 'footer_settings' && (
                      <div className="bg-[#f6f6f7] min-h-full pb-16">
                        <FooterSettingsEditor
                          isStandalone={true}
                          footerConfig={draftFooter}
                          onUpdateFooter={(updatedFooter) => {
                            setDraftFooter((prev) => ({
                              ...prev,
                              ...updatedFooter
                            }));
                          }}
                          onSave={async () => {
                            if (onPersistFooter) {
                              const res = await onPersistFooter(draftFooter);
                              if (!res.ok) {
                                return { ok: false, error: res.error };
                              }
                              showToast('ফুটার ও সোশ্যাল মিডিয়া লিংক সফলভাবে সেভ ও লাইভ আপডেট হয়েছে!');
                              return { ok: true };
                            }
                            const updated = {
                              ...(themeConfig || DEFAULT_THEME_CONFIG),
                              footer: draftFooter
                            };
                            if (onSaveTheme) {
                              onSaveTheme(updated);
                            }
                            showToast('ফুটারের সমস্ত তথ্য সফলভাবে সেভ ও লাইভ আপডেট হয়েছে!');
                            return { ok: true };
                          }}
                        />
                      </div>
                    )}
                    {activeTab === 'seo_generator' && (
                      <div className="bg-[#f6f6f7] min-h-full pb-16 pt-2">
                        <ShopifySEOGeneratorView
                          themeConfig={themeConfig || DEFAULT_THEME_CONFIG}
                          products={products}
                          onUpdateProduct={onUpdateProduct}
                          onSaveSEO={(updatedSEO) => {
                            const updated = {
                              ...(themeConfig || DEFAULT_THEME_CONFIG),
                              seo: updatedSEO
                            };
                            if (onSaveTheme) {
                              onSaveTheme(updated);
                            }
                          }}
                          showToast={showToast}
                        />
                      </div>
                    )}
                    {activeTab === 'sales_agentic' && (
                      <ShopifySalesChannelsView
                        channelType="agentic"
                        products={products}
                      />
                    )}
                    {activeTab === 'sales_pos' && (
                      <ShopifySalesChannelsView
                        channelType="pos"
                        products={products}
                        onPosOrderCompleted={onPosOrderCompleted}
                      />
                    )}
                    {activeTab === 'sales_facebook' && (
                      <ShopifySalesChannelsView
                        channelType="facebook"
                        products={products}
                      />
                    )}

                    {/* VIEW 11: APPS */}
                    {activeTab === 'apps' && <ShopifyAppsView showToast={showToast} />}

                    {/* VIEW 12: SIDEKICK CONVERSATIONS */}
                    {activeTab === 'sidekick_payments' && (
                      <ShopifyVendorPaymentsView products={products} showToast={showToast} />
                    )}
                    {activeTab === 'sidekick_collection' && (
                      <ShopifySidekickView conversationType="collection" />
                    )}
                    {activeTab === 'sidekick_google' && (
                      <ShopifySidekickView conversationType="google" />
                    )}

                    {/* VIEW 13: SETTINGS */}
                    {activeTab === 'settings' && (
                      <ShopifySettingsView showToast={showToast} products={products} />
                    )}

                    {/* VIEW: BILLING (Dedicated GPE Bangladesh Billing View) */}
                    {activeTab === 'billing' && (
                      <div className="bg-[#f1f2f4] min-h-[85vh] rounded-2xl border border-gray-200 p-6">
                        <ShopifyBillingView showToast={showToast} />
                      </div>
                    )}

                    {/* VIEW 14: VENDOR PAYMENT RULES */}
                    {activeTab === 'vendor_payments' && (
                      <ShopifyVendorPaymentsView products={products} showToast={showToast} />
                    )}

                    {/* VIEW 15: GLOBAL DROPSHIPPING & SUPPLIER INTEGRATION (10 SUBMENUS) */}
                    {activeTab.startsWith('dropship_') && (
                      <DropshippingHub
                        activeSubmenu={activeTab as DropshipSubmenuTab}
                        onSelectSubmenu={(tab) => setActiveTab(tab)}
                        storeOrders={orders}
                        storeProducts={products}
                        onPublishProductToStore={(storeProduct) => {
                          const exists = products.some((p) => p.id === storeProduct.id);
                          if (exists) {
                            onUpdateProduct(storeProduct);
                          } else {
                            onAddNewProduct(storeProduct);
                          }
                        }}
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW 16: ADVANCED SEO, AEO, SPEED & MARKETING INTELLIGENCE (12 SUBMENUS) */}
                    {activeTab.startsWith('seo_mkt_') && (
                      <SeoMarketingHub
                        activeSubmenu={activeTab as SeoMarketingSubmenuTab}
                        onSelectSubmenu={(tab) => setActiveTab(tab)}
                        orders={orders}
                        products={products}
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW: COURIER INTEGRATION & FRAUD CHECK DASHBOARD */}
                    {activeTab === 'courier_integration' && (
                      <CourierIntegrationDashboard
                        orders={orders}
                        onNavigateToOrders={() => setActiveTab('orders')}
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW: QUALITY CONTROL & SYSTEM HEALTH DASHBOARD */}
                    {activeTab === 'quality_control' && (
                      <AdminQualityControlView
                        onNavigate={(tab) => setActiveTab(tab)}
                        showToast={showToast}
                      />
                    )}

                    {/* VIEW: CUSTOMER MESSAGES / CONTACT INQUIRIES */}
                    {activeTab === 'customer_messages' && (
                      <CustomerMessagesView
                        showToast={showToast}
                        onUnreadCountChange={setUnreadContactMessagesCount}
                      />
                    )}
                  </>
                )}
              </main>
            </div>
          </>
        )}

        {/* Bulk CSV Product Import Modal */}
        <BulkProductImportModal
          isOpen={isBulkImportOpen}
          onClose={() => setIsBulkImportOpen(false)}
          onBulkImport={handleBulkImport}
        />

        {/* Dropship Product Direct Import Modal (AliExpress, 1688, Alibaba, CJ, Taobao) */}
        <DropshipProductImportModal
          isOpen={isDropshipModalOpen}
          onClose={() => setIsDropshipModalOpen(false)}
          onImportProducts={(importedProducts) => {
            if (onBulkImportProducts) {
              onBulkImportProducts(importedProducts, false);
            } else {
              importedProducts.forEach((p) => onAddNewProduct(p));
            }
          }}
          showToast={showToast}
        />

        {/* Money Receipt & Invoice Modal with Official BanglaXpress Logo */}
        {viewingReceiptOrder && (
          <OrderConfirmationModal
            order={viewingReceiptOrder}
            onClose={() => setViewingReceiptOrder(null)}
            onTrackOrder={(orderId) => {
              setViewingReceiptOrder(null);
              setSelectedOrderId(orderId);
              setActiveTab('orders');
            }}
          />
        )}

        {/* Customer Email & SMS Status Update Modal */}
        <CustomerNotificationModal
          isOpen={!!notifyCustomerOrder}
          onClose={() => setNotifyCustomerOrder(null)}
          order={notifyCustomerOrder}
          onDispatchNotification={({
            orderId,
            targetStatus,
            applyStatusChange,
            phone,
            email,
            channel,
            timelineEntry
          }) => {
            const existing = orders.find((o) => o.id === orderId);
            if (!existing) return;
            const nextStatus = applyStatusChange ? targetStatus : existing.status;
            const updatedOrder: Order = {
              ...existing,
              phone: phone || existing.phone,
              customerEmail: email || existing.customerEmail,
              status: nextStatus,
              timeline: [timelineEntry, ...existing.timeline]
            };
            if (applyStatusChange && targetStatus !== existing.status) {
              onUpdateOrderStatus(orderId, targetStatus);
            }
            if (onUpdateOrder) {
              onUpdateOrder(updatedOrder);
            }
            const label =
              channel === 'both' ? 'SMS ও Email' : channel === 'sms' ? 'SMS' : 'Email';
            showToast(`অর্ডার #${orderId.replace('#', '')} — গ্রাহককে ${label} স্ট্যাটাস আপডেট পাঠানো হয়েছে!`);
          }}
        />
      </div>
    </div>
  );
};
