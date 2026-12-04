import { getAdminAuthHeaders, getAdminProfile } from './adminAuth';
import { getCustomerInMemoryToken } from './customerApi';
import type {
  CustomerProductReview,
  CustomerReviewStatus,
  ProductReviewsResponse,
  ProductReviewStats,
  PublicProductReview
} from '../types/customer';

async function reviewFetch<T>(
  url: string,
  options: RequestInit = {},
  useAdminAuth = false
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'BanglaXpress-Client',
    ...(options.body ? { 'Content-Type': 'application/json' } : {})
  };

  if (useAdminAuth) {
    const profile = getAdminProfile();
    Object.assign(
      headers,
      getAdminAuthHeaders({
        'x-admin-user': profile?.displayName || profile?.username || 'AdminBX'
      })
    );
  } else {
    const customerToken = getCustomerInMemoryToken();
    if (customerToken && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${customerToken}`;
    }
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined)
    }
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data as T;
}

export type ReviewSortOption = 'recent' | 'highest' | 'lowest' | 'helpful';

export function fetchProductReviews(
  productId: string,
  params: {
    sort?: ReviewSortOption;
    rating?: 'all' | 1 | 2 | 3 | 4 | 5;
    page?: number;
    limit?: number;
  } = {}
) {
  const qs = new URLSearchParams();
  if (params.sort) qs.set('sort', params.sort);
  if (params.rating && params.rating !== 'all') qs.set('rating', String(params.rating));
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return reviewFetch<ProductReviewsResponse>(
    `/api/products/${encodeURIComponent(productId)}/reviews${query}`,
    { method: 'GET', cache: 'no-store' }
  );
}

export function fetchRecentPublicReviews() {
  return reviewFetch<{
    ok: boolean;
    totalApproved: number;
    averageRating: number;
    reviews: PublicProductReview[];
  }>('/api/reviews/recent', { method: 'GET', cache: 'no-store' });
}

export function submitProductReview(payload: {
  productId: string;
  rating: number;
  comment: string;
}) {
  return reviewFetch<{
    ok: boolean;
    message: string;
    review: PublicProductReview;
    stats: ProductReviewStats;
  }>('/api/reviews', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updateProductReview(
  reviewId: string,
  payload: { rating: number; comment: string }
) {
  return reviewFetch<{
    ok: boolean;
    message: string;
    review: PublicProductReview;
    stats: ProductReviewStats;
  }>(`/api/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export function deleteProductReview(reviewId: string) {
  return reviewFetch<{
    ok: boolean;
    message: string;
    stats: ProductReviewStats;
  }>(`/api/reviews/${encodeURIComponent(reviewId)}`, {
    method: 'DELETE'
  });
}

export function toggleReviewHelpful(reviewId: string) {
  return reviewFetch<{
    ok: boolean;
    helpfulCount: number;
    isHelpfulByViewer: boolean;
  }>(`/api/reviews/${encodeURIComponent(reviewId)}/helpful`, {
    method: 'POST'
  });
}

export interface AdminReviewItem extends CustomerProductReview {
  customerEmail?: string;
  customerMobile?: string;
}

export interface AdminReviewsListResponse {
  ok: boolean;
  counts: {
    all: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  reviews: AdminReviewItem[];
  productsList: Array<{
    id: string;
    name: string;
    rating: number;
    reviewCount: number;
  }>;
}

export function fetchAdminReviews(params: {
  status?: 'all' | CustomerReviewStatus;
  productId?: string;
  rating?: string;
  verified?: 'all' | 'verified' | 'unverified';
  q?: string;
} = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.productId) qs.set('productId', params.productId);
  if (params.rating) qs.set('rating', params.rating);
  if (params.verified) qs.set('verified', params.verified);
  if (params.q && params.q.trim()) qs.set('q', params.q.trim());
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return reviewFetch<AdminReviewsListResponse>(
    `/api/admin/reviews${query}`,
    { method: 'GET', cache: 'no-store' },
    true
  );
}

export function adminModerateReview(
  reviewId: string,
  status: CustomerReviewStatus,
  moderationNote?: string
) {
  return reviewFetch<{
    ok: boolean;
    review: CustomerProductReview;
    stats: ProductReviewStats;
  }>(
    `/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, moderationNote })
    },
    true
  );
}

export function adminReplyToReview(reviewId: string, adminReply: string) {
  return reviewFetch<{
    ok: boolean;
    review: CustomerProductReview;
  }>(
    `/api/admin/reviews/${encodeURIComponent(reviewId)}/reply`,
    {
      method: 'POST',
      body: JSON.stringify({ adminReply })
    },
    true
  );
}

export function adminDeleteReview(reviewId: string) {
  return reviewFetch<{
    ok: boolean;
    stats: ProductReviewStats;
  }>(
    `/api/admin/reviews/${encodeURIComponent(reviewId)}`,
    {
      method: 'DELETE'
    },
    true
  );
}
