import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  LogIn,
  MessageSquare,
  ShieldCheck,
  Star,
  Store,
  ThumbsUp,
  Trash2,
  XCircle
} from 'lucide-react';
import type {
  CustomerPortalSnapshot,
  ProductReviewStats,
  PublicProductReview
} from '../types/customer';
import {
  deleteProductReview,
  fetchProductReviews,
  submitProductReview,
  toggleReviewHelpful,
  updateProductReview,
  type ReviewSortOption
} from '../utils/reviewApi';

interface ProductReviewsSectionProps {
  productId: string;
  productName: string;
  lang: 'en' | 'bn';
  customerSnapshot?: CustomerPortalSnapshot | null;
  onOpenCustomerLogin?: () => void;
  onStatsUpdated?: (stats: ProductReviewStats) => void;
  compact?: boolean;
}

const STAR_LABELS: Record<1 | 2 | 3 | 4 | 5, { en: string; bn: string }> = {
  1: { en: '1 Star – Poor', bn: '১ স্টার – খারাপ' },
  2: { en: '2 Stars – Fair', bn: '২ স্টার – মোটামুটি' },
  3: { en: '3 Stars – Good', bn: '৩ স্টার – ভালো' },
  4: { en: '4 Stars – Very Good', bn: '৪ স্টার – খুবই ভালো' },
  5: { en: '5 Stars – Excellent', bn: '৫ স্টার – অসাধারণ' }
};

function createEmptyStats(productId: string): ProductReviewStats {
  return {
    productId,
    averageRating: 0,
    totalReviews: 0,
    distribution: {
      5: { count: 0, percentage: 0 },
      4: { count: 0, percentage: 0 },
      3: { count: 0, percentage: 0 },
      2: { count: 0, percentage: 0 },
      1: { count: 0, percentage: 0 }
    }
  };
}

function formatReviewDate(iso: string, lang: 'en' | 'bn'): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return '';
  }
}

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  productId,
  productName,
  lang,
  customerSnapshot = null,
  onOpenCustomerLogin,
  onStatsUpdated,
  compact = false
}) => {
  const [stats, setStats] = useState<ProductReviewStats>(() => createEmptyStats(productId));
  const [reviews, setReviews] = useState<PublicProductReview[]>([]);
  const [viewerReview, setViewerReview] = useState<PublicProductReview | null>(null);
  const [eligibility, setEligibility] = useState({
    loggedIn: Boolean(customerSnapshot?.customer),
    customerName: customerSnapshot?.customer?.fullName || null,
    verifiedPurchase: false,
    deliveredOrderId: null as string | null,
    hasReviewed: false
  });

  const [sortBy, setSortBy] = useState<ReviewSortOption>('recent');
  const [starFilter, setStarFilter] = useState<'all' | 1 | 2 | 3 | 4 | 5>('all');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Submission / Edit form state
  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [isEditingOwn, setIsEditingOwn] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteOwn, setConfirmDeleteOwn] = useState(false);
  const [helpfulBusyId, setHelpfulBusyId] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const onStatsUpdatedRef = useRef(onStatsUpdated);
  useEffect(() => {
    onStatsUpdatedRef.current = onStatsUpdated;
  }, [onStatsUpdated]);

  const loadReviews = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }

      try {
        const res = await fetchProductReviews(productId, {
          sort: sortBy,
          rating: starFilter,
          page: targetPage,
          limit: compact ? 4 : 5
        });

        setStats(res.stats);
        onStatsUpdatedRef.current?.(res.stats);
        setReviews((prev) => (append ? [...prev, ...res.reviews] : res.reviews));
        setHasMore(res.hasMore);
        setTotalFiltered(res.totalFiltered);
        setPage(res.page);
        setViewerReview(res.viewerReview);
        setEligibility(res.viewerEligibility);
      } catch {
        // Keep existing state gracefully
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [productId, sortBy, starFilter, compact]
  );

  // Reset draft form only when switching product or customer session
  useEffect(() => {
    setFormError(null);
    setFormSuccess(null);
    setIsEditingOwn(false);
    setConfirmDeleteOwn(false);
    setSelectedRating(0);
    setHoverRating(0);
    setComment('');
  }, [productId, customerSnapshot?.customer?.id]);

  // Fetch reviews when product, customer, sort, or filter changes
  useEffect(() => {
    setPage(1);
    void loadReviews(1, false);
  }, [productId, customerSnapshot?.customer?.id, sortBy, starFilter, loadReviews]);

  const activeStarValue = hoverRating || selectedRating;
  const trimmedCommentLen = comment.trim().length;
  const remainingChars = Math.max(0, 1000 - comment.length);

  const handleStartEditOwn = () => {
    if (!viewerReview) return;
    setSelectedRating(viewerReview.rating);
    setHoverRating(0);
    setComment(viewerReview.comment);
    setIsEditingOwn(true);
    setConfirmDeleteOwn(false);
    setFormError(null);
    setFormSuccess(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);
    setFormSuccess(null);

    if (selectedRating < 1 || selectedRating > 5) {
      setFormError(
        lang === 'en'
          ? 'Please select a star rating from 1 to 5.'
          : 'অনুগ্রহ করে ১ থেকে ৫ এর মধ্যে একটি স্টার রেটিং নির্বাচন করুন।'
      );
      return;
    }

    const cleanComment = comment.trim();
    if (cleanComment.length < 10) {
      setFormError(
        lang === 'en'
          ? 'Please write at least 10 characters describing your experience.'
          : 'অনুগ্রহ করে পণ্যের অভিজ্ঞতা সম্পর্কে কমপক্ষে ১০ অক্ষরের একটি রিভিউ লিখুন।'
      );
      return;
    }
    if (cleanComment.length > 1000) {
      setFormError(
        lang === 'en'
          ? 'Review comment cannot exceed 1,000 characters.'
          : 'রিভিউ ১০০০ অক্ষরের বেশি হতে পারবে না।'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditingOwn && viewerReview) {
        const res = await updateProductReview(viewerReview.id, {
          rating: selectedRating,
          comment: cleanComment
        });
        setViewerReview(res.review);
        setStats(res.stats);
        onStatsUpdated?.(res.stats);
        setIsEditingOwn(false);
        setFormSuccess(
          lang === 'en'
            ? 'Your review has been updated and sent for admin approval.'
            : 'আপনার রিভিউ আপডেট করা হয়েছে এবং অ্যাডমিন অনুমোদনের জন্য পাঠানো হয়েছে।'
        );
        await loadReviews(1, false);
      } else {
        const res = await submitProductReview({
          productId,
          rating: selectedRating,
          comment: cleanComment
        });
        setViewerReview(res.review);
        setStats(res.stats);
        onStatsUpdated?.(res.stats);
        setSelectedRating(0);
        setComment('');
        setFormSuccess(
          lang === 'en'
            ? 'Thank you! Your review has been submitted and is pending admin approval.'
            : 'ধন্যবাদ! আপনার রিভিউ জমা হয়েছে এবং অ্যাডমিন অনুমোদনের পর প্রদর্শিত হবে।'
        );
        await loadReviews(1, false);
      }
    } catch (err: any) {
      setFormError(
        err?.message ||
          (lang === 'en'
            ? 'Failed to submit review. Please try again.'
            : 'রিভিউ জমা দিতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteOwnReview = async () => {
    if (!viewerReview || isSubmitting) return;
    setIsSubmitting(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const res = await deleteProductReview(viewerReview.id);
      setViewerReview(null);
      setStats(res.stats);
      onStatsUpdated?.(res.stats);
      setConfirmDeleteOwn(false);
      setIsEditingOwn(false);
      setSelectedRating(0);
      setComment('');
      setFormSuccess(
        lang === 'en' ? 'Your review has been deleted.' : 'আপনার রিভিউটি মুছে ফেলা হয়েছে।'
      );
      await loadReviews(1, false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to delete review.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (helpfulBusyId) return;
    setHelpfulBusyId(reviewId);
    try {
      const res = await toggleReviewHelpful(reviewId);
      setReviews((prev) =>
        prev.map((r) =>
          r.id === reviewId
            ? {
                ...r,
                helpfulCount: res.helpfulCount,
                isHelpfulByViewer: res.isHelpfulByViewer
              }
            : r
        )
      );
    } catch {
      // ignore vote rate-limit silently
    } finally {
      setHelpfulBusyId(null);
    }
  };

  const isCustomerLoggedIn = Boolean(customerSnapshot?.customer || eligibility.loggedIn);
  const customerDisplayName =
    customerSnapshot?.customer?.fullName || eligibility.customerName || '';

  const formattedAverage =
    stats.totalReviews > 0 ? stats.averageRating.toFixed(2).replace(/\.?0+$/, (m) => (m === '.00' ? '.0' : '')) : '0.0';

  const statusBadge = (status: PublicProductReview['status']) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
          <CheckCircle2 className="w-3 h-3" />
          {lang === 'en' ? 'Approved' : 'প্রকাশিত'}
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-rose-100 text-rose-800">
          <XCircle className="w-3 h-3" />
          {lang === 'en' ? 'Rejected' : 'বাতিল'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-100 text-amber-800">
        <Clock className="w-3 h-3" />
        {lang === 'en' ? 'Pending Approval' : 'অনুমোদনের অপেক্ষায়'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Rating Summary & 5-Star Distribution Card (matching P2 screenshot styling) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-5 sm:gap-6 p-5 rounded-2xl bg-amber-50/50 border border-amber-200 max-w-4xl">
        <div className="text-center sm:text-left shrink-0 sm:min-w-[155px]">
          <div className="text-4xl sm:text-5xl font-black text-amber-500 font-mono leading-none">
            {formattedAverage}
          </div>
          <div className="flex items-center gap-1 mt-2 justify-center sm:justify-start" aria-label={`Average rating ${formattedAverage} out of 5`}>
            {[1, 2, 3, 4, 5].map((star) => (
              <Star
                key={star}
                className={`w-4 h-4 ${
                  stats.totalReviews > 0 && star <= Math.round(stats.averageRating)
                    ? 'fill-amber-400 text-amber-400'
                    : 'fill-gray-200 text-gray-200'
                }`}
              />
            ))}
          </div>
          <span className="text-xs text-gray-600 font-semibold mt-1.5 block">
            {lang === 'en'
              ? stats.totalReviews === 0
                ? '0 customer reviews'
                : `Based on ${stats.totalReviews} ${stats.totalReviews === 1 ? 'review' : 'reviews'}`
              : `সর্বমোট ${stats.totalReviews} কাস্টমার রিভিউ`}
          </span>
        </div>

        <div className="h-px sm:h-24 w-full sm:w-px bg-amber-200 shrink-0" />

        <div className="flex-1 space-y-1.5 text-xs text-gray-700 w-full">
          {([5, 4, 3, 2, 1] as const).map((starLevel) => {
            const bucket = stats.distribution[starLevel];
            const isSelectedFilter = starFilter === starLevel;
            return (
              <button
                key={starLevel}
                type="button"
                onClick={() => setStarFilter((prev) => (prev === starLevel ? 'all' : starLevel))}
                className={`w-full flex items-center gap-2.5 px-2 py-0.5 rounded-lg transition-colors cursor-pointer ${
                  isSelectedFilter ? 'bg-amber-100/80 font-bold' : 'hover:bg-amber-100/40'
                }`}
                title={
                  lang === 'en'
                    ? `Filter by ${starLevel} stars`
                    : `${starLevel} স্টার রিভিউ দেখুন`
                }
              >
                <span className="w-12 text-left shrink-0 font-semibold">
                  {lang === 'en' ? `${starLevel} Star` : `${starLevel} স্টার`}
                </span>
                <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{ width: `${bucket.percentage}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] w-16 text-right shrink-0">
                  {bucket.percentage}% ({bucket.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Customer's Own Review Status OR Write a Review Form */}
      <div className="max-w-4xl space-y-4">
        {formSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{formSuccess}</span>
          </div>
        )}

        {formError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {/* Guest prompt when not logged in */}
        {!isCustomerLoggedIn ? (
          <div className="p-5 rounded-2xl border border-gray-200 bg-gray-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-rose-600" />
                <span>
                  {lang === 'en'
                    ? 'Have you used this product? Share your review!'
                    : 'পণ্যটি ব্যবহার করে থাকলে আপনার অভিজ্ঞতা শেয়ার করুন'}
                </span>
              </h3>
              <p className="text-xs text-gray-600">
                {lang === 'en'
                  ? 'Please log in to your customer account to rate and write a genuine review.'
                  : 'রেটিং দিতে এবং রিভিউ লিখতে অনুগ্রহ করে আপনার কাস্টমার অ্যাকাউন্টে লগইন করুন।'}
              </p>
            </div>
            {onOpenCustomerLogin && (
              <button
                type="button"
                onClick={onOpenCustomerLogin}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {lang === 'en' ? 'Login to Write Review' : 'রিভিউ লিখতে লগইন করুন'}
                </span>
              </button>
            )}
          </div>
        ) : viewerReview && !isEditingOwn ? (
          /* Customer's Own Submitted Review Card (Pending / Approved / Rejected) */
          <div className="p-4 sm:p-5 rounded-2xl border border-sky-200 bg-sky-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-gray-900">
                  {lang === 'en' ? 'Your Review' : 'আপনার রিভিউ'} ({viewerReview.customerName})
                </span>
                {statusBadge(viewerReview.status)}
                {viewerReview.verifiedPurchase && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    {lang === 'en' ? 'Verified Purchase' : 'ভেরিফাইড ক্রেতা'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleStartEditOwn}
                  className="px-2.5 py-1 rounded-lg bg-white border border-gray-300 hover:border-gray-400 text-gray-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Edit' : 'এডিট'}</span>
                </button>
                {!confirmDeleteOwn ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOwn(true)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Delete' : 'মুছুন'}</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleDeleteOwnReview}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {lang === 'en' ? 'Confirm Delete' : 'নিশ্চিত করুন'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOwn(false)}
                      className="px-2 py-1 rounded-lg bg-white border border-gray-300 text-gray-700 text-[11px] font-semibold cursor-pointer"
                    >
                      {lang === 'en' ? 'Cancel' : 'বাতিল'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    s <= viewerReview.rating
                      ? 'fill-amber-400 text-amber-400'
                      : 'fill-gray-200 text-gray-200'
                  }`}
                />
              ))}
              <span className="text-[11px] font-semibold text-gray-600 ml-1">
                {STAR_LABELS[viewerReview.rating as 1 | 2 | 3 | 4 | 5]?.[lang]}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-gray-800 leading-relaxed whitespace-pre-line">
              {viewerReview.comment}
            </p>

            {viewerReview.status === 'pending' && (
              <p className="text-[11px] text-amber-800 font-medium">
                {lang === 'en'
                  ? 'Your review is currently waiting for store admin approval before appearing publicly.'
                  : 'আপনার রিভিউটি বর্তমানে অ্যাডমিনের অনুমোদনের অপেক্ষায় রয়েছে। অনুমোদিত হলে সবার জন্য প্রদর্শিত হবে।'}
              </p>
            )}
            {viewerReview.status === 'rejected' && viewerReview.moderationNote && (
              <p className="text-[11px] text-rose-700 font-medium">
                {lang === 'en' ? 'Moderation Note:' : 'বাতিলের কারণ:'} {viewerReview.moderationNote}
              </p>
            )}
          </div>
        ) : (
          /* Write or Edit Review Form */
          <form
            onSubmit={handleSubmitReview}
            className="p-4 sm:p-5 rounded-2xl border border-gray-200 bg-white shadow-2xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {isEditingOwn
                    ? lang === 'en'
                      ? 'Edit Your Review'
                      : 'আপনার রিভিউ পরিবর্তন করুন'
                    : lang === 'en'
                    ? `Write a Review for ${productName}`
                    : 'পণ্যটি সম্পর্কে আপনার রিভিউ লিখুন'}
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {lang === 'en' ? 'Reviewing as:' : 'রিভিউদাতা:'}{' '}
                  <strong className="text-gray-800">{customerDisplayName}</strong>
                  {eligibility.verifiedPurchase && (
                    <span className="ml-2 inline-flex items-center gap-1 text-emerald-700 font-bold">
                      <ShieldCheck className="w-3 h-3" />
                      {lang === 'en'
                        ? 'Verified Buyer (Delivered Order)'
                        : 'ভেরিফাইড ক্রেতা (ডেলিভারিকৃত অর্ডার)'}
                    </span>
                  )}
                </p>
              </div>
              {isEditingOwn && (
                <button
                  type="button"
                  onClick={() => setIsEditingOwn(false)}
                  className="px-3 py-1 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  {lang === 'en' ? 'Cancel Edit' : 'বাতিল'}
                </button>
              )}
            </div>

            {/* Interactive 1–5 Star Rating Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-800 block">
                {lang === 'en' ? '1. Select Your Rating *' : '১. আপনার রেটিং নির্বাচন করুন *'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center gap-1"
                  onMouseLeave={() => setHoverRating(0)}
                >
                  {([1, 2, 3, 4, 5] as const).map((starValue) => {
                    const isActive = starValue <= activeStarValue;
                    return (
                      <button
                        key={starValue}
                        type="button"
                        onMouseEnter={() => setHoverRating(starValue)}
                        onClick={() => setSelectedRating(starValue)}
                        aria-label={STAR_LABELS[starValue][lang]}
                        className="p-2 -m-0.5 rounded-lg hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-400 transition-transform active:scale-95 cursor-pointer touch-manipulation"
                      >
                        <Star
                          className={`w-7 h-7 sm:w-6 sm:h-6 transition-colors ${
                            isActive
                              ? 'fill-amber-400 text-amber-500'
                              : 'fill-gray-100 text-gray-300 hover:text-amber-300'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                  {activeStarValue > 0
                    ? STAR_LABELS[activeStarValue as 1 | 2 | 3 | 4 | 5][lang]
                    : lang === 'en'
                    ? 'Tap stars to rate (1–5)'
                    : 'রেটিং দিতে স্টারে ক্লিক করুন (১–৫)'}
                </span>
              </div>
            </div>

            {/* Customer Name (read-only from account) */}
            <div>
              <label className="text-xs font-bold text-gray-800 block mb-1">
                {lang === 'en' ? '2. Customer Name' : '২. আপনার নাম'}
              </label>
              <input
                type="text"
                readOnly
                value={customerDisplayName}
                className="w-full sm:max-w-xs px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-700"
              />
            </div>

            {/* Written Review Comment */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-gray-800">
                  {lang === 'en' ? '3. Written Review *' : '৩. আপনার বিস্তারিত মতামত *'}
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    trimmedCommentLen > 0 && trimmedCommentLen < 10
                      ? 'text-rose-600 font-bold'
                      : 'text-gray-500'
                  }`}
                >
                  {trimmedCommentLen < 10
                    ? lang === 'en'
                      ? `Min 10 chars (${trimmedCommentLen}/10)`
                      : `সর্বনিম্ন ১০ অক্ষর (${trimmedCommentLen}/১০)`
                    : lang === 'en'
                    ? `${remainingChars} chars remaining`
                    : `বাকি ${remainingChars} অক্ষর`}
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? 'Share your experience with this product...'
                    : 'পণ্যটি সম্পর্কে আপনার অভিজ্ঞতা লিখুন...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-100 text-xs sm:text-sm text-gray-900 outline-none transition-all resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-gray-500">
                {lang === 'en'
                  ? 'All reviews are moderated before appearing publicly.'
                  : 'সকল রিভিউ যাচাইয়ের পর ওয়েবসাইটে প্রকাশিত হয়।'}
              </p>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isEditingOwn
                    ? lang === 'en'
                      ? 'Save Updated Review'
                      : 'আপডেট সংরক্ষণ করুন'
                    : lang === 'en'
                    ? 'Submit Review'
                    : 'রিভিউ জমা দিন'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 3. Filter & Sort Controls + Reviews List */}
      <div className="max-w-4xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200">
          {/* Star filter buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 5, 4, 3, 2, 1] as const).map((level) => {
              const active = starFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setStarFilter(level)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-gray-900 text-white border-gray-900'
                      : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                  }`}
                >
                  {level === 'all'
                    ? lang === 'en'
                      ? `All (${stats.totalReviews})`
                      : `সকল (${stats.totalReviews})`
                    : `${level} ★ (${stats.distribution[level].count})`}
                </button>
              );
            })}
          </div>

          {/* Sort dropdown */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-gray-500">
              {lang === 'en' ? 'Sort by:' : 'সাজান:'}
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ReviewSortOption)}
              className="bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-800 outline-none focus:border-rose-500 cursor-pointer"
            >
              <option value="recent">{lang === 'en' ? 'Most Recent' : 'সর্বশেষ'}</option>
              <option value="highest">{lang === 'en' ? 'Highest Rating' : 'সর্বোচ্চ রেটিং'}</option>
              <option value="lowest">{lang === 'en' ? 'Lowest Rating' : 'সর্বনিম্ন রেটিং'}</option>
              <option value="helpful">{lang === 'en' ? 'Most Helpful' : 'সবচেয়ে সহায়ক'}</option>
            </select>
          </div>
        </div>

        {/* Review Cards */}
        {isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
            <span>{lang === 'en' ? 'Loading reviews...' : 'রিভিউ লোড হচ্ছে...'}</span>
          </div>
        ) : reviews.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50/50 space-y-2">
            <Star className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="text-sm font-bold text-gray-800">
              {starFilter === 'all'
                ? lang === 'en'
                  ? 'No reviews yet'
                  : 'এখনো কোনো রিভিউ নেই'
                : lang === 'en'
                ? `No ${starFilter}-star reviews yet`
                : `এখনো কোনো ${starFilter} স্টার রিভিউ নেই`}
            </p>
            <p className="text-xs text-gray-500">
              {lang === 'en'
                ? 'Be the first customer to review this product after using it.'
                : 'এই পণ্য সম্পর্কে আপনার বাস্তব অভিজ্ঞতা প্রথম রিভিউ হিসেবে শেয়ার করুন।'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-4 sm:p-5 rounded-xl border border-gray-200 bg-white space-y-2.5 shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-gray-900 text-xs sm:text-sm">
                      {rev.customerName}
                    </span>
                    {rev.verifiedPurchase ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        {lang === 'en' ? 'Verified Purchase' : 'ভেরিফাইড ক্রেতা'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600">
                        {lang === 'en' ? 'Customer Review' : 'গ্রাহক রিভিউ'}
                      </span>
                    )}
                    {rev.updatedAt && (
                      <span className="text-[10px] text-gray-400">
                        ({lang === 'en' ? 'Edited' : 'সম্পাদিত'})
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-gray-500">
                    {formatReviewDate(rev.createdAt, lang)}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 ${
                        s <= rev.rating
                          ? 'fill-amber-400 text-amber-400'
                          : 'fill-gray-200 text-gray-200'
                      }`}
                    />
                  ))}
                  <span className="text-[11px] font-semibold text-gray-500 ml-1">
                    {STAR_LABELS[rev.rating as 1 | 2 | 3 | 4 | 5]?.[lang]}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-gray-700 leading-relaxed whitespace-pre-line">
                  {rev.comment}
                </p>

                {rev.adminReply && (
                  <div className="mt-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 text-emerald-900 font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          {lang === 'en' ? 'Response from BanglaXpress' : 'BanglaXpress এর উত্তর'}
                        </span>
                      </span>
                      {rev.adminRepliedAt && (
                        <span className="text-[10px] font-normal text-emerald-700">
                          {formatReviewDate(rev.adminRepliedAt, lang)}
                        </span>
                      )}
                    </div>
                    <p className="text-emerald-950 leading-relaxed whitespace-pre-line">
                      {rev.adminReply}
                    </p>
                  </div>
                )}

                <div className="pt-1 flex items-center justify-between text-[11px] text-gray-500">
                  <button
                    type="button"
                    disabled={helpfulBusyId === rev.id}
                    onClick={() => handleToggleHelpful(rev.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                      rev.isHelpfulByViewer
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                        : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                    <span>
                      {lang === 'en' ? 'Helpful' : 'সহায়ক'} ({rev.helpfulCount || 0})
                    </span>
                  </button>
                </div>
              </div>
            ))}

            {hasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={() => loadReviews(page + 1, true)}
                  className="px-5 py-2 rounded-xl bg-white border border-gray-300 hover:border-rose-500 text-xs font-bold text-gray-800 hover:text-rose-600 inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {lang === 'en'
                      ? `Load More Reviews (${Math.max(0, totalFiltered - reviews.length)} remaining)`
                      : `আরও রিভিউ দেখুন (${Math.max(0, totalFiltered - reviews.length)}টি বাকি)`}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
