import { Order, OrderStatus } from '../types';

export const ORDERS_STORAGE_KEY = 'banglaxpress_orders';
export const ADMIN_NOTIFICATIONS_STORAGE_KEY = 'bx_admin_notifications';
export const SEEN_ORDERS_STORAGE_KEY = 'bx_seen_order_ids';
export const SOUND_PREF_STORAGE_KEY = 'bx_admin_notification_sound';

export const BX_ADMIN_NOTIFICATIONS_EVENT = 'bx_admin_notifications_updated';
export const BX_NEW_ORDER_EVENT = 'bx_new_order_placed';

export interface AdminOrderNotification {
  id: string;
  type: 'new_order' | 'customer_update';
  orderId: string;
  customerName: string;
  phone: string;
  customerEmail?: string;
  total: number;
  itemsCount: number;
  paymentMethod: string;
  createdAt: string;
  timestampMs: number;
  read: boolean;
  message: string;
}

export type NotificationChannel = 'both' | 'sms' | 'email';

export interface CustomerStatusTemplate {
  smsText: string;
  emailSubject: string;
  emailHeadline: string;
  emailBody: string;
}

const getSeenOrderIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(SEEN_ORDERS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
};

const saveSeenOrderIds = (ids: Set<string>) => {
  try {
    localStorage.setItem(SEEN_ORDERS_STORAGE_KEY, JSON.stringify(Array.from(ids)));
  } catch (e) {
    console.error('Failed to save seen order IDs:', e);
  }
};

/**
 * Seeds seen order IDs on initial boot so built-in demo orders do not fire false new-order alerts.
 */
export const initializeSeenOrderIds = (initialOrders: Order[]) => {
  try {
    const existingRaw = localStorage.getItem(SEEN_ORDERS_STORAGE_KEY);
    if (!existingRaw) {
      const seedSet = new Set(initialOrders.map((o) => o.id));
      saveSeenOrderIds(seedSet);
    }
  } catch (e) {
    console.error('Failed to initialize seen order IDs:', e);
  }
};

export const getStoredAdminNotifications = (): AdminOrderNotification[] => {
  try {
    const raw = localStorage.getItem(ADMIN_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((n): n is AdminOrderNotification => Boolean(n && typeof n === 'object'))
      .map((n) => ({
        ...n,
        id: String(n.id || `notif-${Math.random().toString(36).slice(2, 7)}`),
        orderId: String(n.orderId || ''),
        customerName: String(n.customerName || 'Customer'),
        phone: String(n.phone || ''),
        total: Number(n.total) || 0,
        itemsCount: Number(n.itemsCount) || 0,
        paymentMethod: String(n.paymentMethod || 'COD'),
        createdAt: String(n.createdAt || ''),
        read: Boolean(n.read),
        message: String(n.message || '')
      }));
  } catch {
    return [];
  }
};

const saveAdminNotifications = (notifications: AdminOrderNotification[]) => {
  try {
    const trimmed = notifications.slice(0, 50);
    localStorage.setItem(ADMIN_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(BX_ADMIN_NOTIFICATIONS_EVENT, { detail: trimmed }));
  } catch (e) {
    console.error('Failed to save admin notifications:', e);
  }
};

export const getUnreadNotificationsCount = (): number => {
  return getStoredAdminNotifications().filter((n) => !n.read).length;
};

export const getNotificationSoundEnabled = (): boolean => {
  try {
    const val = localStorage.getItem(SOUND_PREF_STORAGE_KEY);
    return val !== 'false';
  } catch {
    return true;
  }
};

export const setNotificationSoundEnabled = (enabled: boolean) => {
  try {
    localStorage.setItem(SOUND_PREF_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
};

/**
 * Subtle two-tone Web Audio API alert chime for incoming new orders.
 */
export const playNewOrderChime = () => {
  if (!getNotificationSoundEnabled()) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startTime: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.12, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration);
    };

    playNote(659.25, now, 0.16); // E5
    playNote(880.0, now + 0.13, 0.24); // A5
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio playback may be blocked prior to user gesture; ignore gracefully
  }
};

export const recordNewOrderNotification = (order: Order): AdminOrderNotification => {
  const orderId = String(order?.id || `ORD-${Date.now()}`);
  const seenIds = getSeenOrderIds();
  seenIds.add(orderId);
  saveSeenOrderIds(seenIds);

  const safeItems = Array.isArray(order?.items) ? order.items : [];
  const itemsCount = safeItems.reduce((sum, it) => sum + (Number(it?.quantity) || 0), 0);
  const totalAmount = Number(order?.total) || 0;
  const customerName = String(order?.customerName || 'Customer');
  const paymentMethod = String(order?.paymentMethod || 'cod').toUpperCase();
  const existing = getStoredAdminNotifications();
  const alreadyExists = existing.find((n) => n.orderId === orderId && n.type === 'new_order');
  if (alreadyExists) {
    return alreadyExists;
  }

  const notification: AdminOrderNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'new_order',
    orderId,
    customerName,
    phone: String(order?.phone || ''),
    customerEmail: order?.customerEmail,
    total: totalAmount,
    itemsCount,
    paymentMethod,
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    timestampMs: Date.now(),
    read: false,
    message: `নতুন অর্ডার ${orderId} — ${customerName} (৳${totalAmount.toLocaleString()})`
  };

  saveAdminNotifications([notification, ...existing]);
  window.dispatchEvent(
    new CustomEvent(BX_NEW_ORDER_EVENT, {
      detail: { order, notification }
    })
  );
  return notification;
};

/**
 * Detects any newly arrived orders not yet recorded in seen IDs (e.g., from another tab or prior to Admin open).
 */
export const syncNotificationsWithOrders = (orders: Order[]): AdminOrderNotification[] => {
  if (!Array.isArray(orders) || orders.length === 0) return [];
  const seenIds = getSeenOrderIds();
  const existing = getStoredAdminNotifications();
  const newlyDetected: AdminOrderNotification[] = [];

  for (const order of orders) {
    if (!order || typeof order !== 'object' || !order.id) continue;
    const orderId = String(order.id);
    if (!seenIds.has(orderId)) {
      seenIds.add(orderId);
      const alreadyHasNotif = existing.some((n) => n.orderId === orderId && n.type === 'new_order');
      if (!alreadyHasNotif) {
        const safeItems = Array.isArray(order.items) ? order.items : [];
        const itemsCount = safeItems.reduce((sum, it) => sum + (Number(it?.quantity) || 0), 0);
        const totalAmount = Number(order.total) || 0;
        const customerName = String(order.customerName || 'Customer');
        const paymentMethod = String(order.paymentMethod || 'cod').toUpperCase();
        newlyDetected.push({
          id: `notif-${Date.now()}-${orderId}-${Math.random().toString(36).slice(2, 5)}`,
          type: 'new_order',
          orderId,
          customerName,
          phone: String(order.phone || ''),
          customerEmail: order.customerEmail,
          total: totalAmount,
          itemsCount,
          paymentMethod,
          createdAt: order.createdAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          timestampMs: Date.now(),
          read: false,
          message: `নতুন অর্ডার ${orderId} — ${customerName} (৳${totalAmount.toLocaleString()})`
        });
      }
    }
  }

  if (newlyDetected.length > 0) {
    saveSeenOrderIds(seenIds);
    saveAdminNotifications([...newlyDetected, ...existing]);
  }

  return newlyDetected;
};

export const markNotificationRead = (notificationId: string) => {
  const current = getStoredAdminNotifications();
  const updated = current.map((n) => (n.id === notificationId ? { ...n, read: true } : n));
  saveAdminNotifications(updated);
};

export const markOrderNotificationsRead = (orderId: string) => {
  const current = getStoredAdminNotifications();
  let changed = false;
  const updated = current.map((n) => {
    if (n.orderId === orderId && !n.read) {
      changed = true;
      return { ...n, read: true };
    }
    return n;
  });
  if (changed) {
    saveAdminNotifications(updated);
  }
};

export const markAllNotificationsRead = () => {
  const current = getStoredAdminNotifications();
  const updated = current.map((n) => ({ ...n, read: true }));
  saveAdminNotifications(updated);
};

export const clearAllNotifications = () => {
  saveAdminNotifications([]);
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, { en: string; bn: string }> = {
  pending: { en: 'Pending Verification', bn: 'অপেক্ষমান (Pending)' },
  confirmed: { en: 'Order Confirmed', bn: 'নিশ্চিত হয়েছে (Confirmed)' },
  processing: { en: 'Packing at Warehouse', bn: 'প্যাকিং চলছে (Processing)' },
  shipped: { en: 'Shipped via Courier', bn: 'কুরিয়ারে পাঠানো হয়েছে (Shipped)' },
  delivered: { en: 'Delivered Successfully', bn: 'ডেলিভারি সম্পন্ন (Delivered)' },
  cancelled: { en: 'Order Cancelled', bn: 'অর্ডার বাতিল (Cancelled)' }
};

export const buildOrderStatusTemplates = (
  order: Order,
  targetStatus: OrderStatus,
  language: 'bn' | 'en' = 'bn'
): CustomerStatusTemplate => {
  const safeId = String(order?.id || '');
  const cleanId = safeId.startsWith('#') ? safeId : `#${safeId}`;
  const courier = order?.courierName || 'Steadfast Courier';
  const tracking = order?.trackingNumber || `EXP-${safeId.replace('#', '')}`;
  const totalStr = `৳${(Number(order?.total) || 0).toLocaleString()}`;
  const dueTextBn =
    order.paymentStatus === 'paid'
      ? 'পেমেন্ট: পরিশোধিত (Paid)'
      : `COD পরিশোধযোগ্য: ${totalStr}`;
  const dueTextEn =
    order.paymentStatus === 'paid'
      ? 'Payment: Paid'
      : `COD Amount Due: ${totalStr}`;

  if (language === 'en') {
    const mapEn: Record<OrderStatus, CustomerStatusTemplate> = {
      pending: {
        smsText: `BanglaXpress: Dear ${order.customerName}, we received your order ${cleanId} (${totalStr}). Our team will call shortly to confirm. Track ID: ${tracking}`,
        emailSubject: `Order Received ${cleanId} — BanglaXpress`,
        emailHeadline: 'Thank you for shopping with BanglaXpress!',
        emailBody: `Hi ${order.customerName},\n\nWe have received your order ${cleanId} totaling ${totalStr} (${dueTextEn}). Our verification team will review and confirm your order shortly.\n\nTracking Reference: ${tracking}\nShipping Address: ${order.address}, ${order.district}`
      },
      confirmed: {
        smsText: `BanglaXpress: Good news ${order.customerName}! Your order ${cleanId} (${totalStr}) is CONFIRMED and being prepared for dispatch. Tracking: ${tracking}`,
        emailSubject: `Order Confirmed ${cleanId} — Preparing for Dispatch`,
        emailHeadline: 'Your Order Has Been Confirmed!',
        emailBody: `Hi ${order.customerName},\n\nGreat news! Your order ${cleanId} has been confirmed and queued for packaging at our Dhaka hub.\n\nCourier Partner: ${courier}\nTracking ID: ${tracking}\n${dueTextEn}`
      },
      processing: {
        smsText: `BanglaXpress: Hi ${order.customerName}, your order ${cleanId} is now being quality-checked and packed. Courier handoff soon! Track: ${tracking}`,
        emailSubject: `Order ${cleanId} is Being Packed — BanglaXpress`,
        emailHeadline: 'Your Items Are Being Carefully Packed',
        emailBody: `Hi ${order.customerName},\n\nOur warehouse team is currently checking quality and bubble-wrapping the items for your order ${cleanId}. You will receive another update once handed over to ${courier}.\n\nTracking ID: ${tracking}`
      },
      shipped: {
        smsText: `BanglaXpress: Your order ${cleanId} is SHIPPED via ${courier}! Tracking ID: ${tracking}. ${dueTextEn}. Expect delivery within 24-48 hrs.`,
        emailSubject: `Order Shipped ${cleanId} via ${courier} — Tracking: ${tracking}`,
        emailHeadline: 'Your Package Is On The Way!',
        emailBody: `Hi ${order.customerName},\n\nYour order ${cleanId} has been handed over to ${courier} and is on its way to ${order.address}.\n\nCourier: ${courier}\nConsignment / Tracking ID: ${tracking}\n${dueTextEn}\n\nPlease keep your phone ${order.phone} reachable for the delivery rider.`
      },
      delivered: {
        smsText: `BanglaXpress: Order ${cleanId} has been DELIVERED! Thank you for choosing BanglaXpress. Need help? Call 09678-123456.`,
        emailSubject: `Delivered: Order ${cleanId} — Thank You from BanglaXpress`,
        emailHeadline: 'Your Order Has Been Delivered!',
        emailBody: `Hi ${order.customerName},\n\nYour order ${cleanId} (${totalStr}) has been successfully delivered via ${courier}.\n\nWe hope you love your purchase! If you have any questions or warranty requests, reply to this email or contact our hotline.`
      },
      cancelled: {
        smsText: `BanglaXpress: Notice — Your order ${cleanId} has been cancelled as requested. For re-order or support call 09678-123456.`,
        emailSubject: `Order Cancelled ${cleanId} — BanglaXpress`,
        emailHeadline: 'Order Cancellation Notice',
        emailBody: `Hi ${order.customerName},\n\nThis is to confirm that your order ${cleanId} (${totalStr}) has been cancelled. If this was unexpected or if you would like to place a new order, please reach out to our support team anytime.`
      }
    };
    return mapEn[targetStatus];
  }

  const mapBn: Record<OrderStatus, CustomerStatusTemplate> = {
    pending: {
      smsText: `BanglaXpress: প্রিয় ${order.customerName}, আপনার অর্ডার ${cleanId} (${totalStr}) গৃহীত হয়েছে। দ্রুতই কনফার্মেশন কল পাবেন। ট্র্যাকিং: ${tracking}`,
      emailSubject: `আপনার অর্ডার ${cleanId} সফলভাবে গৃহীত হয়েছে — BanglaXpress`,
      emailHeadline: 'BanglaXpress-এ অর্ডার করার জন্য ধন্যবাদ!',
      emailBody: `প্রিয় ${order.customerName},\n\nআপনার অর্ডার ${cleanId} (মোট ${totalStr}) আমাদের সিস্টেমে সফলভাবে জমা হয়েছে। আমাদের কাস্টমার কেয়ার প্রতিনিধি শীঘ্রই কল করে আপনার ঠিকানা ও অর্ডার নিশ্চিত করবেন।\n\nট্র্যাকিং আইডি: ${tracking}\n${dueTextBn}\nডেলিভারি ঠিকানা: ${order.address}, ${order.district}`
    },
    confirmed: {
      smsText: `BanglaXpress: অভিনন্দন ${order.customerName}! আপনার অর্ডার ${cleanId} (${totalStr}) নিশ্চিত হয়েছে ও প্যাকিংয়ের জন্য প্রস্তুত। ট্র্যাকিং: ${tracking}`,
      emailSubject: `অর্ডার নিশ্চিত হয়েছে ${cleanId} — BanglaXpress`,
      emailHeadline: 'আপনার অর্ডারটি নিশ্চিত (Confirmed) করা হয়েছে!',
      emailBody: `প্রিয় ${order.customerName},\n\nআনন্দের সাথে জানাচ্ছি যে আপনার অর্ডার ${cleanId} সফলভাবে ভেরিফাই ও কনফার্ম করা হয়েছে। শীঘ্রই পণ্যটি প্যাকিং করে কুরিয়ারে পাঠানো হবে।\n\nকুরিয়ার: ${courier}\nট্র্যাকিং আইডি: ${tracking}\n${dueTextBn}`
    },
    processing: {
      smsText: `BanglaXpress: প্রিয় ${order.customerName}, আপনার অর্ডার ${cleanId} মান যাচাই ও নিরাপদে প্যাকিং চলছে। কুরিয়ার হস্তান্তর শীঘ্রই! ট্র্যাকিং: ${tracking}`,
      emailSubject: `অর্ডার ${cleanId} প্যাকিং চলছে — BanglaXpress`,
      emailHeadline: 'আপনার পণ্যটি যত্নসহকারে প্যাক করা হচ্ছে',
      emailBody: `প্রিয় ${order.customerName},\n\nআমাদের ওয়্যারহাউস টিম আপনার অর্ডার ${cleanId}-এর পণ্যগুলোর মান যাচাই করে বাবল র‍্যাপ দিয়ে প্যাকিং সম্পন্ন করছে। কুরিয়ারে হস্তান্তর হওয়ার সাথে সাথেই ট্র্যাকিং আপডেট পাবেন।\n\nট্র্যাকিং আইডি: ${tracking}`
    },
    shipped: {
      smsText: `BanglaXpress: আপনার অর্ডার ${cleanId} ${courier}-এ পাঠানো হয়েছে! ট্র্যাকিং: ${tracking}। ${dueTextBn}। ২৪-৪৮ ঘণ্টায় ডেলিভারি পাবেন।`,
      emailSubject: `কুরিয়ারে পাঠানো হয়েছে: অর্ডার ${cleanId} (${courier})`,
      emailHeadline: 'আপনার পার্সেলটি কুরিয়ারে রওনা হয়েছে!',
      emailBody: `প্রিয় ${order.customerName},\n\nআপনার অর্ডার ${cleanId} এখন ${courier}-এর কাছে হস্তান্তর করা হয়েছে এবং আপনার ঠিকানা (${order.address}) অভিমুখে যাত্রা শুরু করেছে।\n\nকুরিয়ার পার্টনার: ${courier}\nকনসাইনমেন্ট / ট্র্যাকিং আইডি: ${tracking}\n${dueTextBn}\n\nডেলিভারি রাইডার কল করলে অনুগ্রহ করে আপনার ${order.phone} নম্বরটি সচল রাখুন।`
    },
    delivered: {
      smsText: `BanglaXpress: আপনার অর্ডার ${cleanId} ডেলিভারি সম্পন্ন হয়েছে! আমাদের সাথে থাকার জন্য ধন্যবাদ। সহায়তা: 09678-123456`,
      emailSubject: `ডেলিভারি সম্পন্ন: অর্ডার ${cleanId} — BanglaXpress`,
      emailHeadline: 'আপনার অর্ডারটি সফলভাবে ডেলিভারি সম্পন্ন হয়েছে!',
      emailBody: `প্রিয় ${order.customerName},\n\nআপনার অর্ডার ${cleanId} (${totalStr}) ${courier}-এর মাধ্যমে সফলভাবে হস্তান্তর করা হয়েছে।\n\nআমাদের সার্ভিস ও পণ্য আপনার ভালো লেগেছে বলে আশা করি। ওয়ারেন্টি বা যেকোনো প্রয়োজনে আমাদের হটলাইনে যোগাযোগ করুন।`
    },
    cancelled: {
      smsText: `BanglaXpress: আপনার অর্ডার ${cleanId} বাতিল করা হয়েছে। পুনরায় অর্ডার বা সহায়তার জন্য কল করুন: 09678-123456`,
      emailSubject: `অর্ডার বাতিল সংক্রান্ত তথ্য: ${cleanId} — BanglaXpress`,
      emailHeadline: 'আপনার অর্ডারটি বাতিল করা হয়েছে',
      emailBody: `প্রিয় ${order.customerName},\n\nআপনার অনুরোধ অথবা ভেরিফিকেশনের ভিত্তিতে অর্ডার ${cleanId} (${totalStr}) বাতিল করা হয়েছে।\n\nভুলবশত হয়ে থাকলে বা নতুন করে অর্ডার করতে চাইলে আমাদের ওয়েবসাইট ভিজিট করুন অথবা সাপোর্টে যোগাযোগ করুন।`
    }
  };
  return mapBn[targetStatus];
};

export const buildNotificationTimelineEntry = (params: {
  status: OrderStatus;
  channel: NotificationChannel;
  phone: string;
  email?: string;
  smsText?: string;
  emailSubject?: string;
}) => {
  const channelLabel =
    params.channel === 'both'
      ? 'SMS & Email'
      : params.channel === 'sms'
      ? 'SMS'
      : 'Email';

  const targetSummary =
    params.channel === 'both'
      ? `${params.phone} & ${params.email}`
      : params.channel === 'sms'
      ? params.phone
      : params.email || 'customer email';

  return {
    status: params.status,
    title: `Customer ${channelLabel} Status Update Sent`,
    description: `Sent ${channelLabel} notification (${ORDER_STATUS_LABELS[params.status].en}) to ${targetSummary}.${
      params.emailSubject && params.channel !== 'sms' ? ` Subject: "${params.emailSubject}"` : ''
    }`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    completed: true
  };
};
