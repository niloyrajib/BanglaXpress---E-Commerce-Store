import type {
  SupplierOrderRecord,
  SupplierProductRecord,
  SupplierProductVariantRecord
} from '../../src/types/dropship.ts';
import {
  type AdapterOrderSubmitResult,
  type AdapterSearchResult,
  type AdapterTestResult,
  type AdapterTrackingResult,
  type DecryptedCredentials,
  type SupplierAdapter,
  SupplierIntegrationError
} from './types.ts';

const CJ_BASE_URL = 'https://developers.cjdropshipping.com/api2.0/v1';

// CJ Open API 2.0 enforces a strict 1 request / 1 second QPS limit per account.
// Serialize and space out requests by 1,150ms and automatically retry once if a 1-second QPS collision occurs.
let lastCjRequestTime = 0;
let cjQueuePromise: Promise<unknown> = Promise.resolve();

async function cjRateLimitedFetch(
  url: string,
  init?: RequestInit,
  maxRetries = 2
): Promise<{ res: Response; json: any }> {
  const execute = async (): Promise<{ res: Response; json: any }> => {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const now = Date.now();
      const elapsed = now - lastCjRequestTime;
      if (elapsed < 1150) {
        await new Promise((r) => setTimeout(r, 1150 - elapsed));
      }
      lastCjRequestTime = Date.now();

      let res: Response;
      try {
        res = await fetch(url, init);
      } catch (networkErr: any) {
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        throw new SupplierIntegrationError(
          'UPSTREAM_API_ERROR',
          `CJ Dropshipping API is temporarily unreachable (${networkErr?.message || 'network error'}). Please try again shortly.`,
          503
        );
      }
      const json = (await res.json().catch(() => null)) as any;

      const msg = String(json?.message || '');
      const isQpsLimit =
        res.status === 429 ||
        String(json?.code) === '1600200' ||
        msg.toLowerCase().includes('qps limit') ||
        msg.toLowerCase().includes('too many requests');

      // Note: getAccessToken has a 5-minute limit if called repeatedly without caching, whereas catalog endpoints have a 1-second QPS limit.
      if (isQpsLimit && !url.includes('getAccessToken') && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1250 * (attempt + 1)));
        continue;
      }

      return { res, json };
    }
    throw new SupplierIntegrationError(
      'UPSTREAM_API_ERROR',
      'CJ Dropshipping API request retries exhausted. Please wait a moment and try again.',
      503
    );
  };

  const next = cjQueuePromise.then(execute, execute);
  cjQueuePromise = next.catch(() => {});
  return next;
}

interface CachedCjToken {
  apiKey: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: string | null;
}

let memoryTokenCache: CachedCjToken | null = null;
let onTokenRefreshedHook: ((token: string, expiresAt: string | null) => void) | null = null;

export function registerCjTokenPersistenceHook(
  cb: (token: string, expiresAt: string | null) => void
): void {
  onTokenRefreshedHook = cb;
}

function parseCjPrice(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/,/g, '').trim();
    const firstPart = cleaned.split(/--|-/)[0]?.trim() || cleaned;
    const match = firstPart.match(/(\d+(?:\.\d+)?)/);
    if (match) return Number(match[1]);
  }
  return 0;
}

function parseCjImages(rawProduct: any): string[] {
  const images: string[] = [];
  if (Array.isArray(rawProduct?.productImageSet)) {
    for (const img of rawProduct.productImageSet) {
      if (typeof img === 'string' && img.startsWith('http')) images.push(img);
    }
  }
  if (typeof rawProduct?.productImage === 'string') {
    const trimmed = rawProduct.productImage.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.startsWith('http') && !images.includes(item)) {
              images.push(imgUrlClean(item));
            }
          }
        }
      } catch {
        // ignore JSON parse error
      }
    } else if (trimmed.startsWith('http') && !images.includes(trimmed)) {
      images.push(trimmed);
    }
  }
  if (typeof rawProduct?.bigImage === 'string' && rawProduct.bigImage.startsWith('http')) {
    if (!images.includes(rawProduct.bigImage)) images.push(rawProduct.bigImage);
  }
  return images;
}

function imgUrlClean(url: string): string {
  return url.trim();
}

async function getValidAccessToken(
  creds: DecryptedCredentials
): Promise<{ accessToken: string; expiresAt: string | null; freshlyIssued: boolean }> {
  if (!creds.apiKey?.trim()) {
    throw new SupplierIntegrationError(
      'CREDENTIALS_MISSING',
      'CJ Dropshipping API key is not configured. Add your CJ Open API 2.0 key in environment variables or Connect Suppliers.',
      422
    );
  }

  const trimmedKey = creds.apiKey.trim();
  const nowMs = Date.now() + 60_000;

  // 1. Check decrypted DB token first
  if (creds.accessToken?.trim()) {
    const expMs = creds.tokenExpiresAt ? Date.parse(creds.tokenExpiresAt) : Number.POSITIVE_INFINITY;
    if (Number.isNaN(expMs) || expMs > nowMs) {
      memoryTokenCache = {
        apiKey: trimmedKey,
        accessToken: creds.accessToken.trim(),
        expiresAt: creds.tokenExpiresAt || null
      };
      return {
        accessToken: creds.accessToken.trim(),
        expiresAt: creds.tokenExpiresAt || null,
        freshlyIssued: false
      };
    }
  }

  // 2. Check in-memory token cache for same API Key
  if (memoryTokenCache && memoryTokenCache.apiKey === trimmedKey && memoryTokenCache.accessToken) {
    const expMs = memoryTokenCache.expiresAt
      ? Date.parse(memoryTokenCache.expiresAt)
      : Number.POSITIVE_INFINITY;
    if (Number.isNaN(expMs) || expMs > nowMs) {
      return {
        accessToken: memoryTokenCache.accessToken,
        expiresAt: memoryTokenCache.expiresAt,
        freshlyIssued: false
      };
    }

    if (memoryTokenCache.refreshToken) {
      try {
        const refreshRes = await fetch(`${CJ_BASE_URL}/authentication/refreshAccessToken`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: memoryTokenCache.refreshToken })
        });
        const refreshJson = (await refreshRes.json().catch(() => null)) as any;
        if (refreshRes.ok && refreshJson?.result && refreshJson?.data?.accessToken) {
          const nextToken = String(refreshJson.data.accessToken);
          const nextExp = refreshJson.data.accessTokenExpiryDate || null;
          memoryTokenCache = {
            apiKey: trimmedKey,
            accessToken: nextToken,
            refreshToken: refreshJson.data.refreshToken || memoryTokenCache.refreshToken,
            expiresAt: nextExp
          };
          if (onTokenRefreshedHook) onTokenRefreshedHook(nextToken, nextExp);
          return { accessToken: nextToken, expiresAt: nextExp, freshlyIssued: true };
        }
      } catch {
        // Fall through to getAccessToken
      }
    }
  }

  // 3. Exchange API Key for Access Token via official CJ Open API 2.0
  let res: Response;
  try {
    res = await fetch(`${CJ_BASE_URL}/authentication/getAccessToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: trimmedKey })
    });
  } catch (networkErr: any) {
    throw new SupplierIntegrationError(
      'UPSTREAM_API_ERROR',
      `CJ Dropshipping authentication server is temporarily unavailable (${networkErr?.message || 'network error'}). Your BanglaXpress admin session remains active.`,
      503
    );
  }

  const json = (await res.json().catch(() => null)) as any;
  if (!res.ok || !json?.result || !json?.data?.accessToken) {
    const msg =
      json?.message ||
      `CJ Dropshipping authentication failed (upstream HTTP ${res.status}). Verify your CJ Open API Key in Connect Suppliers.`;
    const isRateLimit =
      res.status === 429 ||
      String(json?.code) === '1600200' ||
      String(msg).toLowerCase().includes('qps') ||
      String(msg).toLowerCase().includes('rate') ||
      String(msg).toLowerCase().includes('5 minutes');

    throw new SupplierIntegrationError(
      isRateLimit ? 'RATE_LIMITED' : 'UPSTREAM_API_ERROR',
      msg,
      isRateLimit ? 429 : res.status >= 500 ? 503 : 502
    );
  }

  const issuedToken = String(json.data.accessToken);
  const issuedExp = json.data.accessTokenExpiryDate || null;

  memoryTokenCache = {
    apiKey: trimmedKey,
    accessToken: issuedToken,
    refreshToken: json.data.refreshToken ? String(json.data.refreshToken) : undefined,
    expiresAt: issuedExp
  };

  if (onTokenRefreshedHook) {
    onTokenRefreshedHook(issuedToken, issuedExp);
  }

  return {
    accessToken: issuedToken,
    expiresAt: issuedExp,
    freshlyIssued: true
  };
}

function isCjUpstreamAuthError(res: Response, json: any): boolean {
  const code = String(json?.code || '');
  const msg = String(json?.message || '').toLowerCase();
  return (
    res.status === 401 ||
    res.status === 403 ||
    code === '1600001' ||
    code === '1600002' ||
    code === '1600100' ||
    (msg.includes('token') && (msg.includes('invalid') || msg.includes('expire') || msg.includes('auth')))
  );
}

async function cjAuthorizedFetch(
  url: string,
  creds: DecryptedCredentials,
  init: RequestInit = {}
): Promise<{ res: Response; json: any }> {
  const firstToken = await getValidAccessToken(creds);
  const buildInit = (token: string): RequestInit => {
    const headers = new Headers(init.headers || {});
    headers.set('CJ-Access-Token', token);
    return { ...init, headers };
  };

  let attemptResult = await cjRateLimitedFetch(url, buildInit(firstToken.accessToken));

  if (isCjUpstreamAuthError(attemptResult.res, attemptResult.json) && !firstToken.freshlyIssued) {
    memoryTokenCache = null;
    const refreshed = await getValidAccessToken({
      ...creds,
      accessToken: '',
      tokenExpiresAt: null
    });
    attemptResult = await cjRateLimitedFetch(url, buildInit(refreshed.accessToken));
  }

  return attemptResult;
}

function isCjDomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'cjdropshipping.com' ||
    host.endsWith('.cjdropshipping.com') ||
    host === 'cjdropship.com' ||
    host.endsWith('.cjdropship.com')
  );
}

function looksLikeUrlInput(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('://') ||
    lower.startsWith('www.') ||
    lower.includes('.com') ||
    lower.includes('.net') ||
    lower.includes('.html') ||
    lower.includes('/') ||
    lower.includes('?')
  );
}

function extractCjProductId(input: { url?: string; supplierProductId?: string }): string {
  const rawCandidate = (input.url || input.supplierProductId || '').trim();
  if (!rawCandidate) {
    throw new SupplierIntegrationError(
      'INVALID_INPUT',
      'Provide a valid CJ Dropshipping product URL, Product ID (PID), or CJ SKU.',
      400
    );
  }

  if (/^(?:javascript|data|vbscript|file):/i.test(rawCandidate)) {
    throw new SupplierIntegrationError(
      'INVALID_INPUT',
      'Unsupported URL scheme. Paste a valid cjdropshipping.com product URL, PID, or CJ SKU.',
      400
    );
  }

  const isUrlMode = Boolean(input.url?.trim()) || looksLikeUrlInput(rawCandidate);
  if (isUrlMode) {
    const normalizedUrl = /^https?:\/\//i.test(rawCandidate)
      ? rawCandidate
      : `https://${rawCandidate}`;
    let parsed: URL;
    try {
      parsed = new URL(normalizedUrl);
    } catch {
      throw new SupplierIntegrationError(
        'INVALID_INPUT',
        'Invalid URL format. Please enter a valid cjdropshipping.com product link, CJ Product ID (PID), or CJ SKU.',
        400
      );
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new SupplierIntegrationError(
        'INVALID_INPUT',
        'Only http:// and https:// CJ Dropshipping URLs are supported.',
        400
      );
    }

    if (!isCjDomainHost(parsed.hostname)) {
      throw new SupplierIntegrationError(
        'INVALID_INPUT',
        `Unsupported domain "${parsed.hostname}". Please enter a cjdropshipping.com product URL, CJ Product ID (PID), or CJ SKU.`,
        400
      );
    }

    const paramId =
      parsed.searchParams.get('pid') ||
      parsed.searchParams.get('productId') ||
      parsed.searchParams.get('id');
    if (paramId && /^[A-Za-z0-9_-]{4,64}$/.test(paramId.trim())) {
      return paramId.trim();
    }

    const pathAndQuery = `${parsed.pathname}${parsed.search}`;
    const pMatch =
      pathAndQuery.match(/(?:\/|-)p-([A-Za-z0-9_-]{4,64})(?:\.html|[/?#]|$)/i) ||
      parsed.pathname.match(/\/product(?:-detail)?\/([A-Za-z0-9_-]{6,64})(?:\.html)?$/i) ||
      pathAndQuery.match(/([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})/i) ||
      pathAndQuery.match(/(\d{12,25})/);

    if (pMatch?.[1] && pMatch[1].toLowerCase() !== 'product-detail') {
      return pMatch[1];
    }

    throw new SupplierIntegrationError(
      'INVALID_INPUT',
      'Could not parse a valid CJ Product ID (PID) from the supplied URL. Try entering the CJ Product ID or SKU directly.',
      400
    );
  }

  if (!/^[A-Za-z0-9_-]{4,64}$/.test(rawCandidate)) {
    throw new SupplierIntegrationError(
      'INVALID_INPUT',
      'Invalid CJ Product ID or SKU format. Use letters, numbers, hyphens, or underscores without spaces.',
      400
    );
  }

  return rawCandidate;
}

function normalizeCjProduct(raw: any): SupplierProductRecord {
  const pid = String(raw.pid || raw.id || '');
  if (!pid) {
    throw new SupplierIntegrationError(
      'UPSTREAM_API_ERROR',
      'CJ API returned an incomplete product payload without a PID.',
      502
    );
  }

  const images = parseCjImages(raw);

  const rawVariants: any[] = Array.isArray(raw.variants) ? raw.variants : [];
  const variants: SupplierProductVariantRecord[] = rawVariants.map((v: any, idx: number) => {
    const vPrice = parseCjPrice(v.variantSellPrice ?? v.sellPrice ?? raw.sellPrice);
    const vStockRaw =
      v.variantStock ??
      v.inventoryNum ??
      v.storageNum ??
      (Array.isArray(v.inventories)
        ? v.inventories.reduce(
            (s: number, inv: any) => s + (Number(inv?.totalInventory) || 0),
            0
          )
        : null);
    const hasVStock = vStockRaw !== undefined && vStockRaw !== null && Number.isFinite(Number(vStockRaw));

    return {
      id: `cj_var_${v.vid || idx}`,
      supplierProductId: pid,
      supplierVariantId: String(v.vid || `${pid}_${idx}`),
      sku: String(v.variantSku || `${raw.productSku || pid}-${idx + 1}`),
      title: String(v.variantNameEn || v.variantKey || `Variant ${idx + 1}`),
      options: {
        Specification: String(v.variantKey || v.variantNameEn || `Option ${idx + 1}`)
      },
      supplierPrice: vPrice,
      currency: 'USD',
      stockQty: hasVStock ? Number(vStockRaw) : null,
      stockConfirmed: hasVStock,
      image: v.variantImage || images[0]
    };
  });

  const basePrice =
    parseCjPrice(raw.sellPrice) ||
    variants.find((v) => v.supplierPrice > 0)?.supplierPrice ||
    0;

  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    throw new SupplierIntegrationError(
      'UPSTREAM_API_ERROR',
      `CJ API did not return a confirmed unit price for PID ${pid}.`,
      422
    );
  }

  const rawStock =
    raw.warehouseInventoryNum ??
    raw.storageNum ??
    raw.totalInventoryNum ??
    (variants.some((v) => v.stockConfirmed)
      ? variants.reduce((sum, v) => sum + (v.stockQty || 0), 0)
      : null);

  const stockConfirmed =
    rawStock !== undefined && rawStock !== null && Number.isFinite(Number(rawStock));

  const cleanDescription = String(
    raw.description || raw.productNameEn || raw.productName || ''
  )
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    id: `sp_cj_${pid}`,
    supplierId: 'cjdropshipping',
    supplierName: 'CJ Dropshipping',
    supplierProductId: pid,
    supplierProductUrl: `https://cjdropshipping.com/product/p-${pid}.html`,
    title: String(raw.productNameEn || raw.productName || `CJ Product ${pid}`).trim(),
    originalTitle: String(raw.productName || raw.productNameEn || ''),
    description:
      cleanDescription || String(raw.productNameEn || raw.productName || `CJ Product ${pid}`),
    images,
    sku: String(raw.productSku || `CJ-${pid}`),
    originalPrice: basePrice,
    currency: 'USD',
    availableStock: stockConfirmed ? Number(rawStock) : null,
    stockConfirmed,
    moq: 1,
    weightGrams: parseCjPrice(raw.productWeight) || null,
    dimensionsCm: null,
    processingTime: raw.deliveryCycle ? `${raw.deliveryCycle} days` : '1-3 business days',
    estimatedDelivery: '7-15 days via CJ Packet / DHL to Bangladesh',
    shippingCostEstimated: null,
    shippingCostCurrency: 'USD',
    supplierRating: null,
    specifications: {
      'Source Marketplace': 'CJ Dropshipping Official API 2.0',
      'CJ Product ID (PID)': pid,
      ...(raw.categoryName ? { Category: String(raw.categoryName) } : {}),
      ...(raw.productWeight ? { 'Weight (g)': String(raw.productWeight) } : {}),
      ...(raw.materialNameEn ? { Material: String(raw.materialNameEn) } : {})
    },
    variants,
    dataSource: 'official_api',
    retrievedAt: new Date().toISOString(),
    isAvailable: stockConfirmed ? Number(rawStock) > 0 : true
  };
}

export class CjDropshippingAdapter implements SupplierAdapter {
  readonly supplierId = 'cjdropshipping' as const;

  async testConnection(creds: DecryptedCredentials): Promise<AdapterTestResult> {
    const startMs = Date.now();
    if (!creds.apiKey?.trim()) {
      return {
        connected: false,
        connectionStatus: 'credentials_required',
        authStatus: 'unauthenticated',
        latencyMs: 0,
        message:
          'CJ Dropshipping Open API Key is required. Configure CJ_DROPSHIPPING_API_KEY in environment variables or Connect Suppliers.'
      };
    }

    try {
      const tokenBundle = await getValidAccessToken(creds);

      const { res: verifyRes, json: verifyJson } = await cjRateLimitedFetch(
        `${CJ_BASE_URL}/product/list?pageNum=1&pageSize=1`,
        {
          headers: { 'CJ-Access-Token': tokenBundle.accessToken }
        }
      );

      if (verifyRes.ok && verifyJson?.result) {
        return {
          connected: true,
          connectionStatus: 'connected',
          authStatus: 'oauth_token_active',
          latencyMs: Date.now() - startMs,
          accountTier: 'CJ Open API 2.0 (Live Verified)',
          message:
            'Authenticated with CJ Dropshipping Open API 2.0 and verified live catalog access.',
          refreshedAccessToken: tokenBundle.accessToken,
          tokenExpiresAt: tokenBundle.expiresAt || null
        };
      }

      if (!tokenBundle.freshlyIssued) {
        memoryTokenCache = null;
        const freshBundle = await getValidAccessToken({
          ...creds,
          accessToken: '',
          tokenExpiresAt: null
        });
        return {
          connected: true,
          connectionStatus: 'connected',
          authStatus: 'oauth_token_active',
          latencyMs: Date.now() - startMs,
          accountTier: 'CJ Open API 2.0 (Token Refreshed)',
          message: 'Authenticated with CJ Dropshipping Open API 2.0.',
          refreshedAccessToken: freshBundle.accessToken,
          tokenExpiresAt: freshBundle.expiresAt || null
        };
      }

      return {
        connected: false,
        connectionStatus: 'error',
        authStatus: 'unauthenticated',
        latencyMs: Date.now() - startMs,
        message: verifyJson?.message || 'CJ Dropshipping token verification failed.'
      };
    } catch (err: any) {
      const isRateLimit = err?.code === 'RATE_LIMITED' || err?.statusCode === 429;
      return {
        connected: false,
        connectionStatus: isRateLimit ? 'rate_limited' : 'error',
        authStatus: 'unauthenticated',
        latencyMs: Date.now() - startMs,
        message: err?.message || 'Unable to reach CJ Dropshipping API.'
      };
    }
  }

  async searchProducts(
    query: { query: string; category?: string; page?: number; pageSize?: number },
    creds: DecryptedCredentials
  ): Promise<AdapterSearchResult> {
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize || 12));

    const url = new URL(`${CJ_BASE_URL}/product/list`);
    url.searchParams.set('pageNum', String(page));
    url.searchParams.set('pageSize', String(pageSize));
    if (query.query?.trim()) {
      url.searchParams.set('productNameEn', query.query.trim());
    }
    if (query.category?.trim()) {
      url.searchParams.set('categoryId', query.category.trim());
    }

    const { res, json } = await cjAuthorizedFetch(url.toString(), creds);

    if (!res.ok || !json?.result) {
      throw new SupplierIntegrationError(
        res.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_API_ERROR',
        json?.message || `CJ product search failed (upstream HTTP ${res.status})`,
        res.status === 429 ? 429 : res.status >= 500 ? 503 : 502
      );
    }

    const list: any[] = Array.isArray(json.data?.list) ? json.data.list : [];
    const normalized: SupplierProductRecord[] = [];
    for (const item of list) {
      try {
        normalized.push(normalizeCjProduct(item));
      } catch {
        // Skip items without confirmed pricing
      }
    }

    return {
      products: normalized,
      total: Number(json.data?.total || normalized.length),
      page,
      pageSize
    };
  }

  async fetchProductByUrlOrId(
    input: { url?: string; supplierProductId?: string },
    creds: DecryptedCredentials
  ): Promise<SupplierProductRecord> {
    const pidOrSku = extractCjProductId(input);
    const isUuid = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(pidOrSku);
    const isLikelySku = !isUuid && /^CJ/i.test(pidOrSku);

    const queryCjProduct = async (paramName: 'productSku' | 'pid') => {
      const url = new URL(`${CJ_BASE_URL}/product/query`);
      url.searchParams.set(paramName, pidOrSku);
      return cjAuthorizedFetch(url.toString(), creds);
    };

    let { res, json } = await queryCjProduct(isLikelySku ? 'productSku' : 'pid');

    // If CJ prefix lookup via productSku returned not found, fall back once to pid
    if (isLikelySku && (!res.ok || !json?.result || !json?.data) && !isCjUpstreamAuthError(res, json) && res.status !== 429 && res.status < 500) {
      const fallbackAttempt = await queryCjProduct('pid');
      if (fallbackAttempt.res.ok && fallbackAttempt.json?.result && fallbackAttempt.json?.data) {
        res = fallbackAttempt.res;
        json = fallbackAttempt.json;
      }
    }

    if (!res.ok || !json?.result || !json?.data) {
      if (res.status === 429 || String(json?.code) === '1600200') {
        throw new SupplierIntegrationError(
          'RATE_LIMITED',
          json?.message || 'CJ Dropshipping API rate limit reached. Please wait a few seconds and retry.',
          429
        );
      }
      if (isCjUpstreamAuthError(res, json)) {
        throw new SupplierIntegrationError(
          'UPSTREAM_API_ERROR',
          json?.message ||
            `CJ Dropshipping API rejected credentials (upstream HTTP ${res.status}). Your BanglaXpress admin session remains active—verify your CJ API Key in Connect Suppliers.`,
          502
        );
      }
      if (res.status >= 500) {
        throw new SupplierIntegrationError(
          'UPSTREAM_API_ERROR',
          json?.message || `CJ Dropshipping API is temporarily unavailable (upstream HTTP ${res.status}).`,
          503
        );
      }
      throw new SupplierIntegrationError(
        'NOT_FOUND',
        json?.message || `CJ product query failed for ID "${pidOrSku}" (upstream HTTP ${res.status})`,
        404
      );
    }

    const product = normalizeCjProduct(json.data);

    if (!product.stockConfirmed && product.variants.length > 0) {
      try {
        const firstVid = product.variants[0].supplierVariantId;
        const stockUrl = new URL(`${CJ_BASE_URL}/product/stock/queryByVid`);
        stockUrl.searchParams.set('vid', firstVid);
        const { res: stockRes, json: stockJson } = await cjAuthorizedFetch(
          stockUrl.toString(),
          creds
        );
        if (stockRes.ok && stockJson?.result && Array.isArray(stockJson.data)) {
          const totalInv = stockJson.data.reduce(
            (sum: number, w: any) => sum + (Number(w?.totalInventoryNum ?? w?.storageNum) || 0),
            0
          );
          product.availableStock = totalInv;
          product.stockConfirmed = true;
          product.isAvailable = totalInv > 0;
        }
      } catch {
        // Non-fatal if stock endpoint is rate-limited
      }
    }

    return product;
  }

  async syncProductPriceAndStock(
    supplierProductId: string,
    creds: DecryptedCredentials
  ): Promise<SupplierProductRecord> {
    return this.fetchProductByUrlOrId({ supplierProductId }, creds);
  }

  async submitOrder(
    order: SupplierOrderRecord,
    shippingAddress: {
      customerName: string;
      phone: string;
      address: string;
      city: string;
      countryCode: string;
      postalCode?: string;
    },
    creds: DecryptedCredentials
  ): Promise<AdapterOrderSubmitResult> {
    const payload = {
      orderNumber: order.bxOrderId,
      shippingZip: shippingAddress.postalCode || '1000',
      shippingCountryCode: shippingAddress.countryCode || 'BD',
      shippingCountry: 'Bangladesh',
      shippingProvince: shippingAddress.city || 'Dhaka',
      shippingCity: shippingAddress.city || 'Dhaka',
      shippingAddress: shippingAddress.address,
      shippingCustomerName: shippingAddress.customerName,
      shippingPhone: shippingAddress.phone,
      remark: `BanglaXpress Order ${order.bxOrderId}`,
      products: order.items.map((item) => ({
        vid: item.supplierVariantId || item.supplierProductId,
        quantity: item.quantity
      }))
    };

    const { res, json } = await cjAuthorizedFetch(`${CJ_BASE_URL}/shopping/order/createOrderV2`, creds, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok || !json?.result || !json?.data) {
      throw new SupplierIntegrationError(
        'UPSTREAM_API_ERROR',
        json?.message || `CJ order creation failed (upstream HTTP ${res.status})`,
        isCjUpstreamAuthError(res, json) || res.status >= 500 ? 502 : 400
      );
    }

    const externalId = String(json.data.orderId || json.data.orderNum || json.data);
    return {
      submitted: true,
      externalSupplierOrderId: externalId,
      statusMessage: `Submitted to CJ Dropshipping API (CJ Order ID: ${externalId})`
    };
  }

  async getShipmentTracking(
    trackingNumber: string,
    creds: DecryptedCredentials
  ): Promise<AdapterTrackingResult> {
    if (!trackingNumber) {
      throw new SupplierIntegrationError('INVALID_INPUT', 'Tracking number is required.', 400);
    }

    const url = new URL(`${CJ_BASE_URL}/logistic/trackInfo`);
    url.searchParams.set('trackNumber', trackingNumber);

    const { res, json } = await cjAuthorizedFetch(url.toString(), creds);

    if (!res.ok || !json?.result || !Array.isArray(json.data) || json.data.length === 0) {
      throw new SupplierIntegrationError(
        isCjUpstreamAuthError(res, json) ? 'UPSTREAM_API_ERROR' : 'NOT_FOUND',
        json?.message || `No CJ tracking details found for ${trackingNumber}.`,
        isCjUpstreamAuthError(res, json) ? 502 : 404
      );
    }

    const info = json.data[0];
    const routes = Array.isArray(info.routes) ? info.routes : [];
    return {
      trackingNumber: String(info.trackingNumber || trackingNumber),
      courierName: String(info.logisticName || 'CJ Packet International'),
      currentStatus: 'in_transit',
      estimatedArrival: null,
      events: routes.map((r: any) => ({
        timestamp: String(r.acceptTime || new Date().toISOString()),
        location: String(r.acceptAddress || 'International Hub'),
        status: String(info.trackingStatus || 'In Transit'),
        description: String(r.remark || 'Package processed')
      }))
    };
  }
}

export const cjdropshippingAdapter = new CjDropshippingAdapter();
