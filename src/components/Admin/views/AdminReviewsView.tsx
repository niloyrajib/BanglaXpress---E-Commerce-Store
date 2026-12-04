import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  XCircle
} from 'lucide-react';
import type { CustomerReviewStatus, ProductReviewStats } from '../../../types/customer';
import {
  adminDeleteReview,
  adminModerateReview,
  adminReplyToReview,
  fetchAdminReviews,
  type AdminReviewItem
} from '../../../utils/reviewApi';

interface AdminReviewsViewProps {
  showToast: (msg: string) => void;
  onStatsChanged?: (stats: ProductReviewStats) => void;
  onOpenOrder?: (orderId: string) => void;
}

export const AdminReviewsView: React.FC<AdminReviewsViewProps> = ({
  showToast,
  onStatsChanged,
  onOpenOrder
}) => {
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, pending: 0, approved: 0, rejected: 0 });
  const [productsList, setProductsList] = useState<
    Array<{ id: string; name: string; rating: number; reviewCount: number }>
  >([]);

  const [statusFilter, setStatusFilter] = useState<'all' | CustomerReviewStatus>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [verifiedFilter, setVerifiedFilter] = useState<'all' | 'verified' | 'unverified'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inline moderation/reply/delete state
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [rejectOpenId, setRejectOpenId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminReviews({
        status: statusFilter,
        productId: productFilter,
        rating: ratingFilter,
        verified: verifiedFilter,
        q: searchQuery
      });
      setReviews(res.reviews || []);
      setCounts(res.counts || { all: 0, pending: 0, approved: 0, rejected: 0 });
      setProductsList(res.productsList || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load customer reviews.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, productFilter, ratingFilter, verifiedFilter, searchQuery]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleModerate = async (
    reviewId: string,
    nextStatus: CustomerReviewStatus,
    note?: string
  ) => {
    setBusyId(reviewId);
    try {
      const res = await adminModerateReview(reviewId, nextStatus, note);
      onStatsChanged?.(res.stats);
      setRejectOpenId(null);
      setRejectNote('');
      showToast(
        nextStatus === 'approved'
          ? 'Review approved and live rating recalculated.'
          : nextStatus === 'rejected'
          ? 'Review rejected and removed from public ratings.'
          : 'Review moved to pending.'
      );
      await loadReviews();
    } catch (err: any) {
      showToast(err?.message || 'Moderation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReply = async (reviewId: string) => {
    setBusyId(reviewId);
    try {
      await adminReplyToReview(reviewId, replyDraft.trim());
      setReplyOpenId(null);
      setReplyDraft('');
      showToast(replyDraft.trim() ? 'Admin reply published.' : 'Admin reply removed.');
      await loadReviews();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save reply.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reviewId: string) => {
    setBusyId(reviewId);
    try {
      const res = await adminDeleteReview(reviewId);
      onStatsChanged?.(res.stats);
      setConfirmDeleteId(null);
      showToast('Review deleted and product rating recalculated.');
      await loadReviews();
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete review.');
    } finally {
      setBusyId(null);
    }
  };

  const statusBadge = (status: CustomerReviewStatus) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <XCircle className="w-3 h-3" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
        <Clock className="w-3 h-3" />
        Pending Approval
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#202223] flex items-center gap-2">
            <Star className="w-5 h-5 text-amber-500 fill-amber-400" />
            <span>Customer Reviews &amp; Ratings Moderation</span>
          </h1>
          <p className="text-xs text-[#5c5f62] mt-0.5">
            Moderate genuine customer reviews submitted on BanglaXpress. Product ratings automatically update from approved reviews only.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReviews()}
          className="px-3.5 py-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-gray-800 inline-flex items-center gap-1.5 shadow-2xs cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#e1e3e5] shadow-2xs">
          <span className="text-[11px] font-semibold text-gray-500 uppercase">Total Reviews</span>
          <p className="text-2xl font-black text-gray-900 mt-1 font-mono">{counts.all}</p>
        </div>
        <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-800 uppercase">Pending Approval</span>
          <p className="text-2xl font-black text-amber-700 mt-1 font-mono">{counts.pending}</p>
        </div>
        <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-emerald-800 uppercase">Approved Live</span>
          <p className="text-2xl font-black text-emerald-700 mt-1 font-mono">{counts.approved}</p>
        </div>
        <div className="bg-rose-50/60 p-4 rounded-xl border border-rose-200 shadow-2xs">
          <span className="text-[11px] font-semibold text-rose-800 uppercase">Rejected</span>
          <p className="text-2xl font-black text-rose-700 mt-1 font-mono">{counts.rejected}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#e1e3e5] shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 pb-3">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'approved', label: `Approved (${counts.approved})` },
              { id: 'rejected', label: `Rejected (${counts.rejected})` }
            ] as Array<{ id: 'all' | CustomerReviewStatus; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#006B3C] text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer, email, product..."
              className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-[#006B3C]"
            />
          </div>

          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg bg-white outline-none focus:border-[#006B3C] cursor-pointer"
          >
            <option value="all">All Products</option>
            {productsList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.reviewCount} reviews)
              </option>
            ))}
          </select>

          <select
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg bg-white outline-none focus:border-[#006B3C] cursor-pointer"
          >
            <option value="all">All Star Ratings</option>
            <option value="5">5 Stars – Excellent</option>
            <option value="4">4 Stars – Very Good</option>
            <option value="3">3 Stars – Good</option>
            <option value="2">2 Stars – Fair</option>
            <option value="1">1 Star – Poor</option>
          </select>

          <select
            value={verifiedFilter}
            onChange={(e) => setVerifiedFilter(e.target.value as 'all' | 'verified' | 'unverified')}
            className="px-3 py-2 border border-gray-300 rounded-lg bg-white outline-none focus:border-[#006B3C] cursor-pointer"
          >
            <option value="all">All Buyers</option>
            <option value="verified">Verified Purchase Only</option>
            <option value="unverified">General Reviews Only</option>
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Reviews List */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl border border-[#e1e3e5] p-12 flex items-center justify-center gap-2 text-xs text-gray-500 font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-[#006B3C]" />
            <span>Loading customer reviews...</span>
          </div>
        ) : reviews.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#e1e3e5] p-12 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="text-sm font-bold text-gray-800">No reviews match the current filter</p>
            <p className="text-xs text-gray-500">
              Genuine customer reviews submitted on product pages will appear here for moderation.
            </p>
          </div>
        ) : (
          reviews.map((rev) => {
            const isRowBusy = busyId === rev.id;
            return (
              <div
                key={rev.id}
                className="bg-white rounded-xl border border-[#e1e3e5] p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {rev.productImage && (
                      <img
                        src={rev.productImage}
                        alt={rev.productName}
                        className="w-12 h-12 rounded-lg object-cover border border-gray-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-gray-900">
                          {rev.productName}
                        </span>
                        {statusBadge(rev.status)}
                        {rev.verifiedPurchase ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <ShieldCheck className="w-3 h-3" />
                            Verified Purchase
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600">
                            General Review
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
                        <span>
                          Customer: <strong className="text-gray-900">{rev.customerName}</strong>
                        </span>
                        {rev.customerEmail && <span className="font-mono">{rev.customerEmail}</span>}
                        {rev.customerMobile && <span className="font-mono">{rev.customerMobile}</span>}
                        {rev.orderId && (
                          <button
                            type="button"
                            onClick={() => onOpenOrder?.(rev.orderId!)}
                            className="font-mono text-[#006B3C] hover:underline font-bold cursor-pointer"
                          >
                            Order #{rev.orderId}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:items-end gap-1 shrink-0">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= rev.rating
                              ? 'fill-amber-400 text-amber-400'
                              : 'fill-gray-200 text-gray-200'
                          }`}
                        />
                      ))}
                      <span className="ml-1 text-xs font-bold text-gray-800">{rev.rating}/5</span>
                    </div>
                    <span className="text-[11px] text-gray-500">
                      Submitted: {new Date(rev.createdAt).toLocaleString()}
                    </span>
                    {rev.updatedAt && (
                      <span className="text-[10px] text-gray-400">
                        Updated: {new Date(rev.updatedAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                {/* Review Comment */}
                <p className="text-xs sm:text-sm text-gray-800 bg-gray-50/80 border border-gray-200/80 rounded-lg p-3 leading-relaxed whitespace-pre-line">
                  {rev.comment}
                </p>

                {rev.moderationNote && (
                  <p className="text-[11px] text-rose-700 font-medium">
                    Moderation note: {rev.moderationNote}
                  </p>
                )}

                {rev.adminReply && (
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-1">
                    <div className="flex items-center justify-between text-emerald-900 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <Store className="w-3.5 h-3.5" />
                        <span>Official Store Reply ({rev.adminRepliedBy || 'Admin'})</span>
                      </span>
                      {rev.adminRepliedAt && (
                        <span className="text-[10px] font-normal">
                          {new Date(rev.adminRepliedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <p className="text-emerald-950 whitespace-pre-line">{rev.adminReply}</p>
                  </div>
                )}

                {/* Moderation Action Toolbar */}
                <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {rev.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleModerate(rev.id, 'approved')}
                        className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                    )}

                    {rev.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => {
                          setRejectOpenId((prev) => (prev === rev.id ? null : rev.id));
                          setRejectNote(rev.moderationNote || '');
                          setReplyOpenId(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => {
                        setReplyOpenId((prev) => (prev === rev.id ? null : rev.id));
                        setReplyDraft(rev.adminReply || '');
                        setRejectOpenId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{rev.adminReply ? 'Edit Reply' : 'Reply'}</span>
                    </button>
                  </div>

                  <div>
                    {confirmDeleteId !== rev.id ? (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => setConfirmDeleteId(rev.id)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:border-rose-300 hover:text-rose-700 text-gray-600 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => handleDelete(rev.id)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-300 text-gray-700 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Reject inline box */}
                {rejectOpenId === rev.id && (
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 space-y-2 text-xs">
                    <label className="font-bold text-rose-900 block">
                      Rejection Reason (Optional, shown to author)
                    </label>
                    <input
                      type="text"
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      placeholder="e.g., Off-topic or violates review guidelines"
                      className="w-full px-3 py-1.5 rounded-lg border border-rose-300 bg-white outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleModerate(rev.id, 'rejected', rejectNote.trim())}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectOpenId(null)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-gray-700 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Reply inline box */}
                {replyOpenId === rev.id && (
                  <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-2 text-xs">
                    <label className="font-bold text-emerald-900 block">
                      Official Store Response
                    </label>
                    <textarea
                      rows={2}
                      maxLength={800}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Write a helpful public response from BanglaXpress..."
                      className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-white outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => handleSaveReply(rev.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#006B3C] text-white font-bold cursor-pointer"
                      >
                        Save Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyOpenId(null)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-gray-700 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
