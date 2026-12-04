import type { Order, OrderStatus, PaymentMethod } from '../types.ts';

export type CustomerAccountStatus = 'active' | 'suspended' | 'archived';

export interface CustomerPublicProfile {
  id: string;
  fullName: string;
  mobile: string;
  mobileLocal: string;
  email: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  isVerified: boolean;
  status: CustomerAccountStatus;
  suspendedReason?: string;
  receiveMarketingSms: boolean;
  district: string;
  termsAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  loginCount: number;
}

export interface CustomerAddress {
  id: string;
  customerId: string;
  label: 'Home' | 'Office' | 'Other';
  fullName: string;
  phone: string;
  address: string;
  city: string;
  division: string;
  district: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerPaymentOption {
  id: string;
  customerId: string;
  type: 'bkash' | 'nagad' | 'rocket' | 'card' | 'cod';
  label: string;
  maskedAccount: string;
  isDefault: boolean;
  createdAt: string;
}

export interface CustomerReturnRequest {
  id: string;
  customerId: string;
  orderId: string;
  reason: string;
  details: string;
  refundAmount: number;
  status: 'requested' | 'approved' | 'rejected' | 'refunded';
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCancellationRecord {
  id: string;
  customerId: string;
  orderId: string;
  reason: string;
  refundStatus: 'not_required' | 'pending' | 'refunded';
  orderTotal: number;
  createdAt: string;
}

export type CustomerReviewStatus = 'pending' | 'approved' | 'rejected';

export interface CustomerProductReview {
  id: string;
  customerId: string;
  customerName: string;
  orderId?: string;
  productId: string;
  productName: string;
  productImage?: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  status: CustomerReviewStatus;
  helpfulCount: number;
  helpfulVoterIds?: string[];
  adminReply?: string;
  adminRepliedAt?: string;
  adminRepliedBy?: string;
  moderationNote?: string;
  moderatedBy?: string;
  moderatedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicProductReview {
  id: string;
  customerId: string;
  customerName: string;
  productId: string;
  productName: string;
  productImage?: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  status: CustomerReviewStatus;
  helpfulCount: number;
  isHelpfulByViewer?: boolean;
  isOwnReview?: boolean;
  adminReply?: string;
  adminRepliedAt?: string;
  adminRepliedBy?: string;
  moderationNote?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductReviewDistributionBucket {
  count: number;
  percentage: number;
}

export interface ProductReviewStats {
  productId: string;
  averageRating: number;
  totalReviews: number;
  distribution: {
    5: ProductReviewDistributionBucket;
    4: ProductReviewDistributionBucket;
    3: ProductReviewDistributionBucket;
    2: ProductReviewDistributionBucket;
    1: ProductReviewDistributionBucket;
  };
}

export interface ProductReviewsResponse {
  ok: boolean;
  stats: ProductReviewStats;
  reviews: PublicProductReview[];
  totalFiltered: number;
  page: number;
  limit: number;
  hasMore: boolean;
  viewerReview: PublicProductReview | null;
  viewerEligibility: {
    loggedIn: boolean;
    customerName: string | null;
    verifiedPurchase: boolean;
    deliveredOrderId: string | null;
    hasReviewed: boolean;
  };
}

export interface CustomerActivityLog {
  id: string;
  customerId: string;
  eventType:
    | 'register'
    | 'login_success'
    | 'login_failed'
    | 'logout'
    | 'email_verified'
    | 'verification_sent'
    | 'password_reset_requested'
    | 'password_reset_completed'
    | 'password_changed'
    | 'profile_updated'
    | 'address_added'
    | 'address_updated'
    | 'address_deleted'
    | 'payment_added'
    | 'payment_deleted'
    | 'order_placed'
    | 'order_cancelled'
    | 'return_requested'
    | 'return_updated'
    | 'review_submitted'
    | 'review_updated'
    | 'review_deleted'
    | 'status_changed'
    | 'admin_edit';
  description: string;
  ipAddress?: string;
  createdAt: string;
}

export interface CustomerAdminNote {
  id: string;
  customerId: string;
  adminId: string;
  adminName: string;
  note: string;
  createdAt: string;
}

export interface CustomerAdminAuditLog {
  id: string;
  adminId: string;
  adminName: string;
  customerId: string;
  action: string;
  details: string;
  timestamp: string;
}

export interface CustomerDashboardSummary {
  allOrders: number;
  pendingOrders: number;
  toShipOrders: number;
  toReceiveOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  wishlistCount: number;
  reviewsCount: number;
  addressesCount: number;
  paymentMethodsCount: number;
  lifetimeValue: number;
}

export interface CustomerPortalSnapshot {
  customer: CustomerPublicProfile;
  summary: CustomerDashboardSummary;
  addresses: CustomerAddress[];
  paymentOptions: CustomerPaymentOption[];
  orders: Order[];
  returns: CustomerReturnRequest[];
  cancellations: CustomerCancellationRecord[];
  reviews: CustomerProductReview[];
  wishlistProductIds: string[];
}

export interface AdminCustomerListItem extends CustomerPublicProfile {
  totalOrders: number;
  totalPurchaseValue: number;
  lastOrderDate: string | null;
  addressesCount: number;
  reviewsCount: number;
  returnsCount: number;
  wishlistCount: number;
}

export interface AdminCustomerDetailPayload {
  customer: AdminCustomerListItem;
  addresses: CustomerAddress[];
  paymentOptions: CustomerPaymentOption[];
  orders: Order[];
  returns: CustomerReturnRequest[];
  cancellations: CustomerCancellationRecord[];
  reviews: CustomerProductReview[];
  wishlistProductIds: string[];
  activityLogs: CustomerActivityLog[];
  adminNotes: CustomerAdminNote[];
  passwordResetStatus: {
    hasPendingToken: boolean;
    lastRequestedAt: string | null;
  };
}

export interface AdminCustomerAnalyticsData {
  metrics: {
    totalRegistered: number;
    newToday: number;
    newThisMonth: number;
    verifiedCustomers: number;
    unverifiedCustomers: number;
    activeCustomers: number;
    suspendedCustomers: number;
    archivedCustomers: number;
    purchasingCustomers: number;
    repeatCustomers: number;
    customersWithoutOrders: number;
    totalCustomerRevenue: number;
  };
  charts: {
    dailyRegistrations: Array<{ date: string; count: number }>;
    monthlyGrowth: Array<{ month: string; newCustomers: number; cumulative: number }>;
    verificationBreakdown: Array<{ name: string; value: number; color: string }>;
    purchasingBreakdown: Array<{ name: string; value: number; color: string }>;
    districtDistribution: Array<{ district: string; customers: number }>;
    purchaseActivity: Array<{ date: string; orders: number; revenue: number }>;
  };
}
