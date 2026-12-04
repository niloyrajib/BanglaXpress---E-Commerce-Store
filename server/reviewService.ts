import crypto from 'crypto';
import type { DropshipDatabaseState } from './db.ts';
import type {
  CustomerProductReview,
  CustomerReviewStatus,
  ProductReviewStats,
  PublicProductReview
} from '../src/types/customer.ts';

const DEMO_REVIEW_IDS = new Set(['rev-1', 'rev-2', 'rev-3', 'rev-4']);
const DEMO_REVIEW_PREFIXES = ['gen-', 'user-rev-', 'demo-', 'sample-', 'seed-'];
const DEMO_REVIEW_AUTHOR_NAMES = new Set([
  'শাকিল আহমেদ',
  'ফারহানা করিম',
  'রাকিবুল ইসলাম',
  'সাদিয়া আফরিন',
  'সাদিয়া আফরিন',
  'মেহেদী হাসান রনি',
  'নুসরাত জাহান',
  'তানভীর হাসান',
  'মাহমুদুল হক',
  'সাকিব আল ইমরান',
  'ফারহান আহমেদ',
  'নাজমুল ইসলাম',
  'আরিফুল ইসলাম',
  'জাহিদুল করিম',
  'rafiqul islam',
  'shakil ahmed',
  'kazi mahbub',
  'farhan kabir'
]);

export function isDemoReviewRecord(
  review: Partial<CustomerProductReview> & Record<string, unknown>,
  knownCustomerIds: Set<string>
): boolean {
  if (!review || typeof review !== 'object') return true;
  if (review.isDemo === true || review.isFake === true || review.isSeeded === true || review.isTest === true) {
    return true;
  }
  const id = String(review.id || '').trim().toLowerCase();
  if (DEMO_REVIEW_IDS.has(id) || DEMO_REVIEW_PREFIXES.some((p) => id.startsWith(p))) {
    return true;
  }
  const customerId = String(review.customerId || '').trim();
  if (!customerId || customerId.startsWith('demo-') || customerId.startsWith('seed-')) {
    return true;
  }
  // If customerId does not belong to any real registered customer AND name matches known mock personas
  if (!knownCustomerIds.has(customerId)) {
    const rawName = String(review.customerName || '').trim().toLowerCase();
    for (const mockName of DEMO_REVIEW_AUTHOR_NAMES) {
      if (rawName === mockName || rawName.startsWith(mockName)) {
        return true;
      }
    }
  }
  return false;
}

export function normalizeReviewStatus(rawStatus: unknown): CustomerReviewStatus {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'approved' || s === 'published') return 'approved';
  if (s === 'rejected' || s === 'hidden') return 'rejected';
  return 'pending';
}

export function normalizeReviewRecord(raw: CustomerProductReview): CustomerProductReview {
  const voterIds = Array.isArray(raw.helpfulVoterIds)
    ? Array.from(new Set(raw.helpfulVoterIds.map((v) => String(v).trim()).filter(Boolean)))
    : [];
  const helpfulCount = voterIds.length > 0
    ? voterIds.length
    : Math.max(0, Math.floor(Number(raw.helpfulCount || 0) || 0));
  const clampedRating = Math.min(5, Math.max(1, Math.round(Number(raw.rating || 5) || 5)));

  return {
    ...raw,
    id: String(raw.id || '').trim(),
    customerId: String(raw.customerId || '').trim(),
    customerName: String(raw.customerName || '').trim() || 'Customer',
    orderId: raw.orderId ? String(raw.orderId).trim() : '',
    productId: String(raw.productId || '').trim(),
    productName: String(raw.productName || '').trim(),
    productImage: raw.productImage ? String(raw.productImage) : undefined,
    rating: clampedRating,
    comment: String(raw.comment || '').trim(),
    verifiedPurchase: Boolean(raw.verifiedPurchase),
    status: normalizeReviewStatus((raw as unknown as { status?: unknown }).status),
    helpfulCount,
    helpfulVoterIds: voterIds,
    adminReply: raw.adminReply ? String(raw.adminReply).trim() : undefined,
    adminRepliedAt: raw.adminRepliedAt || undefined,
    adminRepliedBy: raw.adminRepliedBy || undefined,
    moderationNote: raw.moderationNote ? String(raw.moderationNote).trim() : undefined,
    moderatedBy: raw.moderatedBy || undefined,
    moderatedAt: raw.moderatedAt || undefined,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || undefined
  };
}

export function computeReviewStatsFromList(
  productId: string,
  allReviews: CustomerProductReview[]
): ProductReviewStats {
  const approved = allReviews.filter(
    (r) => r.productId === productId && normalizeReviewStatus(r.status) === 'approved'
  );
  const totalReviews = approved.length;
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;

  for (const rev of approved) {
    const star = Math.min(5, Math.max(1, Math.round(Number(rev.rating) || 0))) as 1 | 2 | 3 | 4 | 5;
    counts[star] += 1;
    sum += star;
  }

  const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(2)) : 0;
  const pct = (c: number) => (totalReviews > 0 ? Math.round((c / totalReviews) * 100) : 0);

  return {
    productId,
    averageRating,
    totalReviews,
    distribution: {
      5: { count: counts[5], percentage: pct(counts[5]) },
      4: { count: counts[4], percentage: pct(counts[4]) },
      3: { count: counts[3], percentage: pct(counts[3]) },
      2: { count: counts[2], percentage: pct(counts[2]) },
      1: { count: counts[1], percentage: pct(counts[1]) }
    }
  };
}

export function recalculateProductRatingStats(
  db: DropshipDatabaseState,
  productId: string
): { stats: ProductReviewStats; mutated: boolean } {
  const stats = computeReviewStatsFromList(productId, db.customer_reviews || []);
  let mutated = false;
  if (Array.isArray(db.custom_products)) {
    const idx = db.custom_products.findIndex((p) => p.id === productId);
    if (idx >= 0) {
      const prev = db.custom_products[idx];
      if (prev.rating !== stats.averageRating || prev.reviewCount !== stats.totalReviews) {
        db.custom_products[idx] = {
          ...prev,
          rating: stats.averageRating,
          reviewCount: stats.totalReviews
        };
        mutated = true;
      }
    }
  }
  return { stats, mutated };
}

export function recalculateAllProductRatings(db: DropshipDatabaseState): boolean {
  if (!Array.isArray(db.custom_products)) return false;
  let mutated = false;
  for (let i = 0; i < db.custom_products.length; i += 1) {
    const prod = db.custom_products[i];
    const stats = computeReviewStatsFromList(prod.id, db.customer_reviews || []);
    if (prod.rating !== stats.averageRating || prod.reviewCount !== stats.totalReviews) {
      db.custom_products[i] = {
        ...prod,
        rating: stats.averageRating,
        reviewCount: stats.totalReviews
      };
      mutated = true;
    }
  }
  return mutated;
}

export function cleanupDemoReviewsAndSync(db: DropshipDatabaseState): boolean {
  let mutated = false;
  const knownCustomerIds = new Set((db.customers || []).map((c) => c.id));
  const rawReviews = Array.isArray(db.customer_reviews) ? db.customer_reviews : [];

  const filtered: CustomerProductReview[] = [];
  for (const raw of rawReviews) {
    if (isDemoReviewRecord(raw as unknown as Record<string, unknown>, knownCustomerIds)) {
      mutated = true;
      continue;
    }
    const normalized = normalizeReviewRecord(raw);
    if (
      normalized.status !== (raw as unknown as { status?: string }).status ||
      !Array.isArray(raw.helpfulVoterIds) ||
      normalized.helpfulCount !== raw.helpfulCount
    ) {
      mutated = true;
    }
    filtered.push(normalized);
  }

  if (filtered.length !== rawReviews.length || mutated) {
    db.customer_reviews = filtered;
  }

  if (recalculateAllProductRatings(db)) {
    mutated = true;
  }

  return mutated;
}

export function checkCustomerDeliveredPurchase(
  db: DropshipDatabaseState,
  customerId: string,
  productId: string
): { verifiedPurchase: boolean; deliveredOrderId: string | null } {
  if (!customerId || !productId) {
    return { verifiedPurchase: false, deliveredOrderId: null };
  }
  const deliveredOrders = (db.store_orders || [])
    .filter(
      (o) =>
        o.customerId === customerId &&
        o.status === 'delivered' &&
        Array.isArray(o.items) &&
        o.items.some((it) => {
          const itemAny = it as unknown as { productId?: string; id?: string };
          return itemAny.productId === productId || itemAny.id === productId;
        })
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (deliveredOrders.length > 0) {
    return { verifiedPurchase: true, deliveredOrderId: deliveredOrders[0].id };
  }
  return { verifiedPurchase: false, deliveredOrderId: null };
}

export function computeViewerVoterKey(
  customerId: string | null,
  ip: string,
  userAgent: string
): string {
  if (customerId) return `cust:${customerId}`;
  const raw = `${ip}|${userAgent.slice(0, 120)}`;
  const digest = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
  return `anon:${digest}`;
}

export function toPublicReview(
  rev: CustomerProductReview,
  viewerCustomerId: string | null,
  viewerVoterKey: string | null
): PublicProductReview {
  const isOwnReview = Boolean(viewerCustomerId && rev.customerId === viewerCustomerId);
  const voters = Array.isArray(rev.helpfulVoterIds) ? rev.helpfulVoterIds : [];
  const isHelpfulByViewer = Boolean(viewerVoterKey && voters.includes(viewerVoterKey));

  return {
    id: rev.id,
    customerId: rev.customerId,
    customerName: rev.customerName,
    productId: rev.productId,
    productName: rev.productName,
    productImage: rev.productImage,
    rating: rev.rating,
    comment: rev.comment,
    verifiedPurchase: rev.verifiedPurchase,
    status: normalizeReviewStatus(rev.status),
    helpfulCount: Math.max(0, rev.helpfulCount ?? voters.length),
    isHelpfulByViewer,
    isOwnReview,
    adminReply: rev.adminReply,
    adminRepliedAt: rev.adminRepliedAt,
    adminRepliedBy: rev.adminRepliedBy,
    moderationNote: isOwnReview ? rev.moderationNote : undefined,
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt
  };
}
