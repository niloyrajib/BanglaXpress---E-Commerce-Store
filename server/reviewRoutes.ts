import type { Express, Request } from 'express';
import crypto from 'crypto';
import type { AdminRole, RolePermissions } from '../src/types/dropship.ts';
import type { CustomerProductReview, CustomerReviewStatus } from '../src/types/customer.ts';
import { appendAuditLog, readDb, writeDb } from './db.ts';
import { sanitizePlainText } from './contactEmailService.ts';
import { appendCustomerActivity } from './customerService.ts';
import {
  checkSlidingRateLimit,
  getClientIp,
  requireCustomerAuth,
  resolveAuthenticatedCustomer
} from './customerRoutes.ts';
import {
  checkCustomerDeliveredPurchase,
  computeReviewStatsFromList,
  computeViewerVoterKey,
  normalizeReviewStatus,
  recalculateProductRatingStats,
  toPublicReview
} from './reviewService.ts';

type GetActorFn = (req: Request) => { actor: string; role: AdminRole; permissions: RolePermissions };

const reviewWriteRateMap = new Map<string, number[]>();
const helpfulVoteRateMap = new Map<string, number[]>();

export function registerReviewRoutes(
  app: Express,
  getRequestActor: GetActorFn,
  onReviewsMutated?: () => void
) {
  // =========================================================================
  // 1. PUBLIC PRODUCT REVIEWS & STATS
  // =========================================================================

  // Public recent approved reviews (for Homepage CustomerReviews section)
  app.get('/api/reviews/recent', (_req, res) => {
    const db = readDb();
    const approved = (db.customer_reviews || [])
      .filter((r) => normalizeReviewStatus(r.status) === 'approved')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const totalApproved = approved.length;
    const sum = approved.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    const averageRating = totalApproved > 0 ? Number((sum / totalApproved).toFixed(2)) : 0;

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      totalApproved,
      averageRating,
      reviews: approved.slice(0, 8).map((r) => toPublicReview(r, null, null))
    });
  });

  // Public product reviews with sorting, star filtering, pagination, and logged-in eligibility/own review
  app.get('/api/products/:productId/reviews', (req, res) => {
    const productId = String(req.params.productId || '').trim();
    if (!productId) {
      return res.status(400).json({ ok: false, error: 'Product ID is required.' });
    }

    const db = readDb();
    const auth = resolveAuthenticatedCustomer(req);
    const viewerCustomer = auth.customer;
    const viewerCustomerId = viewerCustomer?.id || null;
    const viewerVoterKey = computeViewerVoterKey(
      viewerCustomerId,
      getClientIp(req),
      String(req.header('user-agent') || '')
    );

    const stats = computeReviewStatsFromList(productId, db.customer_reviews || []);

    const sortParam = String(req.query?.sort || 'recent').toLowerCase();
    const ratingFilterRaw = String(req.query?.rating || 'all').toLowerCase();
    const ratingFilter =
      ['1', '2', '3', '4', '5'].includes(ratingFilterRaw) ? Number(ratingFilterRaw) : null;

    const rawPage = Number(req.query?.page || 1);
    const rawLimit = Number(req.query?.limit || 5);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(50, Math.floor(rawLimit)) : 5;

    let approvedList = (db.customer_reviews || []).filter(
      (r) => r.productId === productId && normalizeReviewStatus(r.status) === 'approved'
    );

    if (ratingFilter !== null) {
      approvedList = approvedList.filter((r) => Math.round(r.rating) === ratingFilter);
    }

    approvedList.sort((a, b) => {
      if (sortParam === 'highest') {
        if (b.rating !== a.rating) return b.rating - a.rating;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortParam === 'lowest') {
        if (a.rating !== b.rating) return a.rating - b.rating;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortParam === 'helpful') {
        const bHelp = b.helpfulCount || 0;
        const aHelp = a.helpfulCount || 0;
        if (bHelp !== aHelp) return bHelp - aHelp;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      // Default: most recent
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const totalFiltered = approvedList.length;
    const startIdx = (page - 1) * limit;
    const sliced = approvedList.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + sliced.length < totalFiltered;

    const ownRecord = viewerCustomerId
      ? (db.customer_reviews || []).find(
          (r) => r.customerId === viewerCustomerId && r.productId === productId
        ) || null
      : null;

    const purchaseCheck = viewerCustomerId
      ? checkCustomerDeliveredPurchase(db, viewerCustomerId, productId)
      : { verifiedPurchase: false, deliveredOrderId: null };

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      stats,
      reviews: sliced.map((r) => toPublicReview(r, viewerCustomerId, viewerVoterKey)),
      totalFiltered,
      page,
      limit,
      hasMore,
      viewerReview: ownRecord ? toPublicReview(ownRecord, viewerCustomerId, viewerVoterKey) : null,
      viewerEligibility: {
        loggedIn: Boolean(viewerCustomer),
        customerName: viewerCustomer?.fullName || null,
        verifiedPurchase: purchaseCheck.verifiedPurchase,
        deliveredOrderId: purchaseCheck.deliveredOrderId,
        hasReviewed: Boolean(ownRecord)
      }
    });
  });

  // =========================================================================
  // 2. CUSTOMER REVIEW CREATE, EDIT, DELETE & HELPFUL VOTE
  // =========================================================================

  app.post('/api/reviews', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    if (!checkSlidingRateLimit(reviewWriteRateMap, `create:${customerId}`, 6, 30)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many review attempts. Please wait a minute and try again.'
      });
    }

    const productId = String(req.body?.productId || '').trim();
    const rawRating = Number(req.body?.rating);
    const comment = sanitizePlainText(req.body?.comment || '', 1000).trim();

    if (!productId) {
      return res.status(400).json({ ok: false, error: 'Product ID is required.' });
    }
    if (!Number.isInteger(rawRating) || rawRating < 1 || rawRating > 5) {
      return res.status(400).json({ ok: false, error: 'Please select a star rating between 1 and 5.' });
    }
    if (comment.length < 10) {
      return res.status(400).json({
        ok: false,
        error: 'Review comment must be at least 10 characters long.'
      });
    }
    if (comment.length > 1000) {
      return res.status(400).json({
        ok: false,
        error: 'Review comment cannot exceed 1,000 characters.'
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return res.status(401).json({ ok: false, error: 'Customer account not found.' });
    }

    const product = (db.custom_products || []).find((p) => p.id === productId || p.slug === productId);
    if (!product) {
      return res.status(404).json({ ok: false, error: 'Product not found.' });
    }

    const alreadyReviewed = (db.customer_reviews || []).find(
      (r) => r.customerId === customerId && r.productId === product.id
    );
    if (alreadyReviewed) {
      return res.status(409).json({
        ok: false,
        code: 'DUPLICATE_REVIEW',
        error: 'You have already submitted a review for this product. You can edit your existing review instead.'
      });
    }

    // Server-side verified purchase check (ignores any client-spoofed verifiedPurchase/orderId)
    const purchaseCheck = checkCustomerDeliveredPurchase(db, customerId, product.id);
    const nowIso = new Date().toISOString();

    const newReview: CustomerProductReview = {
      id: `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      customerId,
      customerName: customer.fullName,
      orderId: purchaseCheck.deliveredOrderId || '',
      productId: product.id,
      productName: product.name,
      productImage: Array.isArray(product.images) ? product.images[0] : undefined,
      rating: rawRating,
      comment,
      verifiedPurchase: purchaseCheck.verifiedPurchase,
      status: 'pending',
      helpfulCount: 0,
      helpfulVoterIds: [],
      createdAt: nowIso
    };

    db.customer_reviews.unshift(newReview);
    const { stats } = recalculateProductRatingStats(db, product.id);

    appendCustomerActivity(db, {
      customerId,
      eventType: 'review_submitted',
      description: `Submitted ${rawRating}-star review for ${product.name} (pending moderation)`,
      ipAddress: getClientIp(req)
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    const voterKey = computeViewerVoterKey(
      customerId,
      getClientIp(req),
      String(req.header('user-agent') || '')
    );

    return res.status(201).json({
      ok: true,
      message: 'Thank you! Your review has been submitted and is pending admin approval.',
      review: toPublicReview(newReview, customerId, voterKey),
      stats
    });
  });

  app.put('/api/reviews/:id', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const reviewId = String(req.params.id || '').trim();
    if (!reviewId) {
      return res.status(400).json({ ok: false, error: 'Review ID is required.' });
    }

    const rawRating = Number(req.body?.rating);
    const comment = sanitizePlainText(req.body?.comment || '', 1000).trim();
    if (!Number.isInteger(rawRating) || rawRating < 1 || rawRating > 5) {
      return res.status(400).json({ ok: false, error: 'Please select a star rating between 1 and 5.' });
    }
    if (comment.length < 10) {
      return res.status(400).json({
        ok: false,
        error: 'Review comment must be at least 10 characters long.'
      });
    }

    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const existing = db.customer_reviews[idx];
    if (existing.customerId !== customerId) {
      return res.status(403).json({ ok: false, error: 'You are not authorized to edit this review.' });
    }

    const customer = db.customers.find((c) => c.id === customerId);
    const purchaseCheck = checkCustomerDeliveredPurchase(db, customerId, existing.productId);
    const nowIso = new Date().toISOString();

    const updated: CustomerProductReview = {
      ...existing,
      customerName: customer?.fullName || existing.customerName,
      rating: rawRating,
      comment,
      verifiedPurchase: existing.verifiedPurchase || purchaseCheck.verifiedPurchase,
      orderId: existing.orderId || purchaseCheck.deliveredOrderId || '',
      // Edited reviews return to pending moderation until reviewed by admin
      status: 'pending',
      moderationNote: undefined,
      moderatedBy: undefined,
      moderatedAt: undefined,
      updatedAt: nowIso
    };

    db.customer_reviews[idx] = updated;
    const { stats } = recalculateProductRatingStats(db, existing.productId);

    appendCustomerActivity(db, {
      customerId,
      eventType: 'review_updated',
      description: `Updated review for ${existing.productName} (${rawRating} stars, pending approval)`,
      ipAddress: getClientIp(req)
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    const voterKey = computeViewerVoterKey(
      customerId,
      getClientIp(req),
      String(req.header('user-agent') || '')
    );

    return res.json({
      ok: true,
      message: 'Your review has been updated and sent for admin approval.',
      review: toPublicReview(updated, customerId, voterKey),
      stats
    });
  });

  app.delete('/api/reviews/:id', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const reviewId = String(req.params.id || '').trim();
    if (!reviewId) {
      return res.status(400).json({ ok: false, error: 'Review ID is required.' });
    }

    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const existing = db.customer_reviews[idx];
    if (existing.customerId !== customerId) {
      return res.status(403).json({ ok: false, error: 'You are not authorized to delete this review.' });
    }

    db.customer_reviews.splice(idx, 1);
    const { stats } = recalculateProductRatingStats(db, existing.productId);

    appendCustomerActivity(db, {
      customerId,
      eventType: 'review_deleted',
      description: `Deleted review for ${existing.productName}`,
      ipAddress: getClientIp(req)
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    return res.json({
      ok: true,
      message: 'Review deleted.',
      stats
    });
  });

  app.post('/api/reviews/:id/helpful', (req, res) => {
    const reviewId = String(req.params.id || '').trim();
    if (!reviewId) {
      return res.status(400).json({ ok: false, error: 'Review ID is required.' });
    }

    const auth = resolveAuthenticatedCustomer(req);
    const voterKey = computeViewerVoterKey(
      auth.customer?.id || null,
      getClientIp(req),
      String(req.header('user-agent') || '')
    );

    if (!checkSlidingRateLimit(helpfulVoteRateMap, voterKey, 25, 180)) {
      return res.status(429).json({ ok: false, error: 'Too many helpful votes. Please slow down.' });
    }

    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const rev = db.customer_reviews[idx];
    if (normalizeReviewStatus(rev.status) !== 'approved') {
      return res.status(400).json({ ok: false, error: 'Only approved reviews can be marked helpful.' });
    }

    const voters = Array.isArray(rev.helpfulVoterIds) ? [...rev.helpfulVoterIds] : [];
    const existingVoteIdx = voters.indexOf(voterKey);
    let voted = false;
    if (existingVoteIdx >= 0) {
      voters.splice(existingVoteIdx, 1);
      voted = false;
    } else {
      voters.push(voterKey);
      voted = true;
    }

    db.customer_reviews[idx] = {
      ...rev,
      helpfulVoterIds: voters,
      helpfulCount: voters.length
    };
    writeDb(db);

    return res.json({
      ok: true,
      helpfulCount: voters.length,
      isHelpfulByViewer: voted
    });
  });

  // =========================================================================
  // 3. ADMIN REVIEW MODERATION ENDPOINTS (NO FAKE REVIEW CREATION ALLOWED)
  // =========================================================================

  app.get('/api/admin/reviews', (req, res) => {
    const { role, permissions } = getRequestActor(req);
    if (
      role !== 'super_admin' &&
      role !== 'product_manager' &&
      role !== 'order_manager' &&
      !permissions.canImportAndEditProducts
    ) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to manage reviews.`
      });
    }

    const db = readDb();
    const allReviews = [...(db.customer_reviews || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const counts = {
      all: allReviews.length,
      pending: allReviews.filter((r) => normalizeReviewStatus(r.status) === 'pending').length,
      approved: allReviews.filter((r) => normalizeReviewStatus(r.status) === 'approved').length,
      rejected: allReviews.filter((r) => normalizeReviewStatus(r.status) === 'rejected').length
    };

    const statusFilter = String(req.query?.status || 'all').toLowerCase();
    const productFilter = String(req.query?.productId || 'all').trim();
    const ratingFilterRaw = String(req.query?.rating || 'all').trim();
    const verifiedFilter = String(req.query?.verified || 'all').toLowerCase();
    const searchQuery = String(req.query?.q || '').trim().toLowerCase();

    const filtered = allReviews.filter((r) => {
      const st = normalizeReviewStatus(r.status);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (productFilter !== 'all' && r.productId !== productFilter) return false;
      if (['1', '2', '3', '4', '5'].includes(ratingFilterRaw) && Math.round(r.rating) !== Number(ratingFilterRaw)) {
        return false;
      }
      if (verifiedFilter === 'verified' && !r.verifiedPurchase) return false;
      if (verifiedFilter === 'unverified' && r.verifiedPurchase) return false;
      if (searchQuery) {
        const cust = db.customers.find((c) => c.id === r.customerId);
        const matches =
          (r.customerName || '').toLowerCase().includes(searchQuery) ||
          (cust?.email || '').toLowerCase().includes(searchQuery) ||
          (cust?.mobile || '').toLowerCase().includes(searchQuery) ||
          (r.productName || '').toLowerCase().includes(searchQuery) ||
          (r.comment || '').toLowerCase().includes(searchQuery) ||
          (r.orderId || '').toLowerCase().includes(searchQuery);
        if (!matches) return false;
      }
      return true;
    });

    const customersById = new Map(db.customers.map((c) => [c.id, c]));
    const items = filtered.map((r) => {
      const cust = customersById.get(r.customerId);
      return {
        ...r,
        status: normalizeReviewStatus(r.status),
        customerEmail: cust?.email || '',
        customerMobile: cust?.mobile || ''
      };
    });

    const productsList = (db.custom_products || []).map((p) => ({
      id: p.id,
      name: p.name,
      rating: p.rating,
      reviewCount: p.reviewCount
    }));

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      counts,
      reviews: items,
      productsList
    });
  });

  app.patch('/api/admin/reviews/:id/moderate', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (
      role !== 'super_admin' &&
      role !== 'product_manager' &&
      role !== 'order_manager' &&
      !permissions.canImportAndEditProducts
    ) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to moderate reviews.`
      });
    }

    const reviewId = String(req.params.id || '').trim();
    const nextStatusRaw = String(req.body?.status || '').trim().toLowerCase();
    if (!['pending', 'approved', 'rejected'].includes(nextStatusRaw)) {
      return res.status(400).json({
        ok: false,
        error: 'Status must be one of: pending, approved, rejected.'
      });
    }
    const nextStatus = nextStatusRaw as CustomerReviewStatus;
    const moderationNote = req.body?.moderationNote
      ? sanitizePlainText(req.body.moderationNote, 500).trim()
      : undefined;

    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const existing = db.customer_reviews[idx];
    const nowIso = new Date().toISOString();

    db.customer_reviews[idx] = {
      ...existing,
      status: nextStatus,
      moderationNote: moderationNote !== undefined ? moderationNote : existing.moderationNote,
      moderatedBy: actor,
      moderatedAt: nowIso
    };

    const { stats } = recalculateProductRatingStats(db, existing.productId);
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Review ${nextStatus}: ${existing.productName}`,
      category: 'publish',
      status: 'success',
      details: `Review ${reviewId} by ${existing.customerName} (${existing.rating}★) marked ${nextStatus}`
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    return res.json({
      ok: true,
      review: db.customer_reviews[idx],
      stats
    });
  });

  app.post('/api/admin/reviews/:id/reply', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (
      role !== 'super_admin' &&
      role !== 'product_manager' &&
      role !== 'order_manager' &&
      !permissions.canImportAndEditProducts
    ) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to reply to reviews.`
      });
    }

    const reviewId = String(req.params.id || '').trim();
    const replyText = sanitizePlainText(req.body?.adminReply || '', 800).trim();

    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const existing = db.customer_reviews[idx];
    const nowIso = new Date().toISOString();

    db.customer_reviews[idx] = {
      ...existing,
      adminReply: replyText || undefined,
      adminRepliedAt: replyText ? nowIso : undefined,
      adminRepliedBy: replyText ? actor : undefined
    };

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: replyText ? `Replied to review for ${existing.productName}` : `Cleared reply on review ${reviewId}`,
      category: 'publish',
      status: 'success',
      details: `Review ${reviewId} by ${existing.customerName}`
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    return res.json({
      ok: true,
      review: db.customer_reviews[idx]
    });
  });

  app.delete('/api/admin/reviews/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (
      role !== 'super_admin' &&
      role !== 'product_manager' &&
      role !== 'order_manager' &&
      !permissions.canImportAndEditProducts
    ) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to delete reviews.`
      });
    }

    const reviewId = String(req.params.id || '').trim();
    const db = readDb();
    const idx = (db.customer_reviews || []).findIndex((r) => r.id === reviewId);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Review not found.' });
    }

    const existing = db.customer_reviews[idx];
    db.customer_reviews.splice(idx, 1);

    const { stats } = recalculateProductRatingStats(db, existing.productId);
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Deleted customer review (${existing.rating}★)`,
      category: 'publish',
      status: 'warning',
      details: `Deleted review ${reviewId} on ${existing.productName} by ${existing.customerName}`
    });

    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    return res.json({
      ok: true,
      stats
    });
  });
}
