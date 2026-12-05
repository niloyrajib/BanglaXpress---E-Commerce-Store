import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dns from 'dns';
import net from 'net';

// Load .env from both the executable directory (cPanel/Passenger) and cwd without overwriting valid host secrets with blanks
(() => {
  const placeholderValues = new Set(['', 'MY_GEMINI_API_KEY', 'MY_APP_URL']);
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const envCandidates = Array.from(
    new Set([
      path.resolve(moduleDir, '.env'),
      path.resolve(moduleDir, '..', '.env'),
      path.resolve(process.cwd(), '.env')
    ])
  );
  for (const envPath of envCandidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      for (const [key, rawVal] of Object.entries(parsed)) {
        const val = String(rawVal ?? '').trim();
        if (!val) continue;
        const current = String(process.env[key] ?? '').trim();
        if (!current || placeholderValues.has(current)) {
          process.env[key] = rawVal;
        }
      }
    } catch {
      // ignore malformed .env
    }
  }
})();
import type { Coupon, DropshipPlatform, HostingProviderType, Order, Product, StoreDomainRecord, ThemeConfig } from './src/types.ts';
import type {
  AdminRole,
  ImportedProductRecord,
  PricingPreset,
  PricingRuleRecord,
  RolePermissions,
  SupplierOrderRecord,
  SupplierOrderWorkflowStatus,
  SupplierProductRecord,
  SupplierShipmentRecord,
  SyncIntervalOption
} from './src/types/dropship.ts';
import { decryptSecret, encryptSecret, maskSecret } from './server/crypto.ts';
import { sanitizePlainText } from './server/contactEmailService.ts';
import { normalizeBangladeshMobile } from './server/customerService.ts';
import { registerAdminAuthRoutes, requireAdminAuth, resolveAdminSession } from './server/adminAuth.ts';
import {
  appendAuditLog,
  buildBootstrapPayload,
  extractDataUriImageToMedia,
  generateCollectionSlug,
  getDbVersion,
  OFFICIAL_SUPPLIERS,
  readDb,
  recomputeConnectionCounters,
  ROLE_PERMISSIONS_LIST,
  upgradeStorefrontImageUrl,
  writeDb,
  type DropshipDatabaseState,
  type StoreCollectionRecord,
  type PurchaseOrderDbRecord,
  type StockTransferDbRecord,
  type GiftCardDbRecord
} from './server/db.ts';
import {
  detectMarketplaceFromUrl,
  getDecryptedCredentialsForSupplier,
  getSupplierAdapter
} from './server/adapters/index.ts';
import { exchangeAliExpressOAuthCode } from './server/adapters/aliexpressAdapter.ts';
import { SupplierIntegrationError } from './server/adapters/types.ts';
import { computeBangladeshPricing, selectApplicablePricingRule } from './server/pricing.ts';
import { runGeminiProductAssistant } from './server/geminiAssistant.ts';
import { intervalToMs, runSupplierSyncJob, startSyncSchedulerLoop } from './server/syncScheduler.ts';
import {
  buildRequiredDnsRecords,
  generateVerificationToken,
  getHostingGuideNote,
  isValidDomainName,
  normalizeDomainName,
  performLiveDnsCheck,
  performLiveSslCheck
} from './server/domainService.ts';
import { buildPublicSeoPixelConfig, registerSeoMarketingRoutes } from './server/seoMarketingRoutes.ts';
import { registerCmsRoutes } from './server/cmsRoutes.ts';
import {
  buildCmsPublicPayload,
  syncCollectionMediaToLibrary,
  syncProductMediaToLibrary
} from './server/cmsService.ts';
import { registerCustomerRoutes } from './server/customerRoutes.ts';
import { registerReviewRoutes } from './server/reviewRoutes.ts';
import { registerPaymentRoutes } from './server/payment/paymentRoutes.ts';
import { getResolvedZiniPayConfig } from './server/payment/ziniPayConfig.ts';
import { startZiniPayReconciliationScheduler } from './server/payment/verification/paymentVerification.ts';
import {
  computeReviewStatsFromList,
  recalculateAllProductRatings,
  recalculateProductRatingStats
} from './server/reviewService.ts';
import { startContactEmailQueueLoop } from './server/contactEmailService.ts';
import {
  appendSeoSyncLog,
  invalidateSitemapCache,
  normalizeCanonicalSiteUrl
} from './server/seoMarketingService.ts';
import {
  checkProductSlugCollision,
  slugifyUnicodeSegment,
  suggestProductSlugFromTitle,
  validateProductSlugFormat
} from './src/utils/slugValidation.ts';
import { VALID_COUPONS } from './src/data/mockData.ts';
import {
  classifyInitialRoute,
  isPublicProduct,
  KNOWN_CMS_PATHS,
  matchProductForRoute,
  normalizePathname
} from './src/utils/routeClassifier.ts';
import { getCategorySlug, getProductPath, getProductSlug } from './src/utils/productUrl.ts';
import { resolveCategoryBySlug } from './src/utils/categoryMatcher.ts';
import {
  buildDefaultFooterSocialLinks,
  normalizeAndValidateSocialLinks
} from './src/utils/footerSocialLinks.ts';

const rawPort = Number(process.env.APP_PORT || process.env.PORT || 3000);
const PORT = rawPort === 8080 ? 3000 : rawPort;

function getRequestActor(req: Request): { actor: string; role: AdminRole; permissions: RolePermissions } {
  const session = req.adminSession || resolveAdminSession(req);
  if (!session) {
    return {
      actor: 'Anonymous',
      role: 'guest' as AdminRole,
      permissions: {
        role: 'guest' as AdminRole,
        label: 'Unauthenticated',
        description: 'Unauthenticated Guest',
        canManageConnections: false,
        canImportAndEditProducts: false,
        canPublishProducts: false,
        canSyncInventory: false,
        canManageOrders: false,
        canManagePricingAndFinance: false,
        canViewCredentialsMeta: false
      }
    };
  }

  const headerRole = req.header('x-admin-role');
  const requestedRole =
    session.role === 'super_admin' && headerRole
      ? (String(headerRole) as AdminRole)
      : session.role;
  const matched = ROLE_PERMISSIONS_LIST.find((r) => r.role === requestedRole) ||
    ROLE_PERMISSIONS_LIST.find((r) => r.role === session.role);

  const permissions: RolePermissions = matched || {
    role: session.role,
    label: session.role,
    description: 'Restricted Role',
    canManageConnections: false,
    canImportAndEditProducts: false,
    canPublishProducts: false,
    canSyncInventory: false,
    canManageOrders: false,
    canManagePricingAndFinance: false,
    canViewCredentialsMeta: false
  };
  const actor = String(session.displayName || session.username || 'AdminBX').slice(0, 80);
  return { actor, role: permissions.role, permissions };
}

function sendError(res: Response, err: unknown, fallbackStatus = 400) {
  if (err instanceof SupplierIntegrationError) {
    // Never emit 401/403 from supplier integration adapters so third-party supplier auth failures never expire the BanglaXpress admin session.
    const safeStatus =
      err.statusCode === 401 || err.statusCode === 403
        ? err.code === 'CREDENTIALS_MISSING'
          ? 422
          : 502
        : err.statusCode;
    return res.status(safeStatus).json({
      error: err.message,
      code: err.code
    });
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  const safeFallback = fallbackStatus === 401 || fallbackStatus === 403 ? 500 : fallbackStatus;
  return res.status(safeFallback).json({ error: message, code: 'SERVER_ERROR' });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(compression());
  app.use(express.json({ limit: '30mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Server-side Admin Auth endpoints & global route protection for /api/admin/* and /api/dropship/*
  registerAdminAuthRoutes(app);
  app.use('/api/admin', (req, res, next) =>
    req.path.startsWith('/auth/') ? next() : requireAdminAuth(req, res, next)
  );
  app.use('/api/dropship', (req, res, next) =>
    req.path === '/aliexpress/callback' ? next() : requireAdminAuth(req, res, next)
  );

  // Loop-safe HTTPS Enforcement, Secondary Domain Redirect & Dynamic 301/302 Redirect Middleware
  // Skips /api/* and static files so admin, APIs & assets never break.
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return next();

    const rawHost = String(req.headers.host || '').split(':')[0].toLowerCase();
    const isPreviewOrLocal =
      !rawHost ||
      rawHost === 'localhost' ||
      rawHost === '127.0.0.1' ||
      rawHost === '0.0.0.0' ||
      rawHost.endsWith('.run.app');

    const db = readDb();
    const cfg = db.domain_config;
    const primaryNorm = cfg?.primaryDomain ? normalizeDomainName(cfg.primaryDomain) : 'banglaxpress.store';

    if (!isPreviewOrLocal && cfg && cfg.primaryDomain) {
      const cleanHost = rawHost.replace(/^www\./, '');
      const primaryRec = cfg.domains.find((d) => d.id === cfg.primaryDomainId || d.domain === primaryNorm);
      const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim()
        .toLowerCase();

      // 0. Canonical non-www enforcement (301 permanent redirect: www.<primary> -> https://<primary>)
      if (
        primaryNorm &&
        !primaryNorm.startsWith('www.') &&
        rawHost === `www.${primaryNorm}`
      ) {
        return res.redirect(301, `https://${primaryNorm}${req.originalUrl}`);
      }

      // 1. Secondary domain -> Primary domain redirect (strictly prevents self-redirect & loops)
      const matchedSecondary = cfg.domains.find(
        (d) =>
          d.role !== 'primary' &&
          d.redirectToPrimary &&
          normalizeDomainName(d.domain) === cleanHost
      );

      if (
        matchedSecondary &&
        primaryRec &&
        primaryRec.status === 'verified' &&
        primaryNorm !== cleanHost
      ) {
        const targetProto = cfg.enforceHttps ? 'https' : forwardedProto || 'https';
        const targetUrl = `${targetProto}://${primaryNorm}${req.originalUrl}`;
        return res.redirect(matchedSecondary.redirectType === 302 ? 302 : 301, targetUrl);
      }

      // 2. HTTP -> HTTPS enforcement on primary domain (only when SSL is active & behind proxy)
      if (
        cfg.enforceHttps &&
        cfg.httpToHttpsRedirect &&
        forwardedProto === 'http' &&
        cleanHost === primaryNorm &&
        primaryRec?.ssl?.httpsEnabled
      ) {
        return res.redirect(301, `https://${primaryNorm}${req.originalUrl}`);
      }
    }

    // 3. Dynamic Product / CMS / Technical SEO 301 & 302 Redirects (runs on local, preview & cPanel production)
    const reqPathRaw = req.path || '/';
    const isSystemOrAssetPath =
      reqPathRaw === '/' ||
      reqPathRaw.startsWith('/assets/') ||
      reqPathRaw.startsWith('/cms-media/') ||
      reqPathRaw.startsWith('/api/cms-media/') ||
      reqPathRaw === '/robots.txt' ||
      reqPathRaw === '/sitemap.xml' ||
      reqPathRaw.startsWith('/sitemap-') ||
      /\.(js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|json|map|txt|xml)$/i.test(reqPathRaw);

    if (!isSystemOrAssetPath) {
      let decodedPath = reqPathRaw;
      try {
        decodedPath = decodeURIComponent(reqPathRaw);
      } catch {
        decodedPath = reqPathRaw;
      }
      const cleanReqPath = decodedPath.length > 1 ? decodedPath.replace(/\/+$/, '') : decodedPath;
      const redirects = db.seo_marketing?.technicalSeo?.redirects || [];
      const firstRule = redirects.find(
        (r) => r.enabled && r.fromPath.toLowerCase() === cleanReqPath.toLowerCase()
      );

      if (firstRule) {
        // Resolve multi-hop chains safely up to 5 hops & guard against circular loops
        let currentTarget = firstRule.toPath;
        const visited = new Set<string>([cleanReqPath.toLowerCase()]);
        let statusCode = firstRule.statusCode === 302 ? 302 : 301;
        let loopDetected = false;

        for (let hop = 0; hop < 5; hop++) {
          const targetLower = currentTarget.toLowerCase();
          if (visited.has(targetLower)) {
            loopDetected = true;
            break;
          }
          visited.add(targetLower);
          const nextRule = redirects.find(
            (r) => r.enabled && r.fromPath.toLowerCase() === targetLower
          );
          if (!nextRule) break;
          currentTarget = nextRule.toPath;
          if (nextRule.statusCode === 301) statusCode = 301;
        }

        if (!loopDetected && currentTarget && currentTarget.toLowerCase() !== cleanReqPath.toLowerCase()) {
          // Track hit counter
          firstRule.hits = (firstRule.hits || 0) + 1;
          writeDb(db);

          // Preserve query string cleanly
          const qIdx = req.originalUrl.indexOf('?');
          const queryPart = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
          let finalLocation = currentTarget;
          if (queryPart) {
            finalLocation += currentTarget.includes('?') ? `&${queryPart.slice(1)}` : queryPart;
          }
          if (!isPreviewOrLocal && finalLocation.startsWith('/') && primaryNorm) {
            finalLocation = `https://${primaryNorm}${finalLocation}`;
          }
          return res.redirect(statusCode, finalLocation);
        }
      }
    }

    return next();
  });

  // 1. Bootstrap full dropshipping repository (filtered by actor role)
  app.get('/api/dropship/bootstrap', (req, res) => {
    const db = readDb();
    const { role } = getRequestActor(req);
    return res.json(buildBootstrapPayload(db, role));
  });

  // 2. Reveal decrypted API credentials for editing (Super Admin only)
  app.get('/api/dropship/credentials/:supplierId/reveal', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        error: `Role "${permissions.label}" is not authorized to inspect supplier API credentials.`
      });
    }
    const supplierId = req.params.supplierId as DropshipPlatform;
    const db = readDb();
    const supplier = db.suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      return res.status(404).json({ error: 'Unknown supplier identifier.' });
    }
    const creds = getDecryptedCredentialsForSupplier(db, supplierId);
    return res.json({
      supplierId,
      apiKey: creds.apiKey || '',
      appSecret: creds.appSecret || '',
      accessToken: creds.accessToken || '',
      partnerGatewayUrl: creds.partnerGatewayUrl || '',
      accountId: creds.accountId || ''
    });
  });

  // 2b. Save encrypted API credentials + all editable platform/connection/sync/FX fields (Super Admin only)
  app.post('/api/dropship/credentials/:supplierId', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        error: `Role "${permissions.label}" is not authorized to modify supplier API credentials.`
      });
    }

    const supplierId = req.params.supplierId as DropshipPlatform;
    const db = readDb();
    const supplier = db.suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      return res.status(404).json({ error: 'Unknown supplier identifier.' });
    }

    const {
      apiKey,
      appSecret,
      accessToken,
      partnerGatewayUrl,
      accountId,
      // Editable Supplier Profile Fields
      name,
      domain,
      region,
      defaultCurrency,
      apiAvailability,
      developerPortalUrl,
      accountRequirements,
      rateLimitNote,
      // Editable Connection & Sync Fields
      integrationProviderMode,
      accountTier,
      warehouseLocation,
      defaultShippingMethod,
      syncInterval,
      autoSyncEnabled,
      // Editable Exchange Rate Field
      exchangeRateToBDT
    } = req.body || {};

    const currentCreds = getDecryptedCredentialsForSupplier(db, supplierId);
    const existingIdx = db.supplier_credentials.findIndex((c) => c.supplierId === supplierId);
    const existing = existingIdx >= 0 ? db.supplier_credentials[existingIdx] : null;
    const now = new Date().toISOString();

    const finalApiKey =
      typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : currentCreds.apiKey || '';
    const finalAppSecret =
      typeof appSecret === 'string' && appSecret.trim()
        ? appSecret.replace(/^<|>$/g, '').trim()
        : currentCreds.appSecret || '';
    const finalAccessToken =
      typeof accessToken === 'string' && accessToken.trim()
        ? accessToken.trim()
        : currentCreds.accessToken || '';

    const updatedRow = {
      supplierId,
      encryptedApiKey: finalApiKey ? encryptSecret(finalApiKey) : existing?.encryptedApiKey || '',
      encryptedAppSecret: finalAppSecret
        ? encryptSecret(finalAppSecret)
        : existing?.encryptedAppSecret || '',
      encryptedAccessToken: finalAccessToken
        ? encryptSecret(finalAccessToken)
        : existing?.encryptedAccessToken || '',
      partnerGatewayUrl:
        typeof partnerGatewayUrl === 'string'
          ? partnerGatewayUrl.trim()
          : existing?.partnerGatewayUrl || '',
      accountId:
        typeof accountId === 'string' ? accountId.trim() : existing?.accountId || '',
      tokenExpiresAt: existing?.tokenExpiresAt || null,
      updatedAt: now,
      updatedBy: actor
    };

    if (existingIdx >= 0) {
      db.supplier_credentials[existingIdx] = updatedRow;
    } else {
      db.supplier_credentials.push(updatedRow);
    }

    // Apply editable supplier profile fields
    if (typeof name === 'string' && name.trim()) supplier.name = name.trim();
    if (typeof domain === 'string' && domain.trim()) supplier.domain = domain.trim();
    if (typeof region === 'string' && region.trim()) supplier.region = region.trim();
    if (defaultCurrency === 'USD' || defaultCurrency === 'CNY') {
      supplier.defaultCurrency = defaultCurrency;
    }
    if (
      apiAvailability === 'official_open_api' ||
      apiAvailability === 'official_partner_approval_required' ||
      apiAvailability === 'authorized_third_party_gateway'
    ) {
      supplier.apiAvailability = apiAvailability;
    }
    if (typeof developerPortalUrl === 'string' && developerPortalUrl.trim()) {
      supplier.developerPortalUrl = developerPortalUrl.trim();
    }
    if (typeof accountRequirements === 'string') {
      supplier.accountRequirements = accountRequirements.trim();
    }
    if (typeof rateLimitNote === 'string') {
      supplier.rateLimitNote = rateLimitNote.trim();
    }

    // Apply editable Exchange Rate override if passed
    const parsedFx = Number(exchangeRateToBDT);
    if (!Number.isNaN(parsedFx) && parsedFx > 0) {
      const targetCurrency = supplier.defaultCurrency || 'USD';
      const fxIdx = db.exchange_rates.findIndex((r) => r.currency === targetCurrency);
      const fxRow = {
        currency: targetCurrency,
        rateToBDT: parsedFx,
        source: 'manual_admin' as const,
        updatedAt: now,
        updatedBy: actor
      };
      if (fxIdx >= 0) db.exchange_rates[fxIdx] = fxRow;
      else db.exchange_rates.push(fxRow);
    }

    const creds = getDecryptedCredentialsForSupplier(db, supplierId);
    const adapter = getSupplierAdapter(supplierId);
    const testResult = await adapter.testConnection(creds);

    const conn = db.supplier_connections.find((c) => c.supplierId === supplierId);
    if (conn) {
      conn.connectionStatus = testResult.connectionStatus;
      conn.authStatus = testResult.authStatus;
      conn.lastTestedAt = now;
      conn.lastError = testResult.connected ? null : testResult.message;
      if (
        integrationProviderMode === 'official_api' ||
        integrationProviderMode === 'authorized_gateway' ||
        integrationProviderMode === 'manual_workflow'
      ) {
        conn.integrationProviderMode = integrationProviderMode;
      }
      if (typeof accountTier === 'string' && accountTier.trim()) {
        conn.accountTier = accountTier.trim();
      } else if (testResult.accountTier) {
        conn.accountTier = testResult.accountTier;
      }
      if (typeof warehouseLocation === 'string') {
        conn.warehouseLocation = warehouseLocation.trim() || undefined;
      }
      if (typeof defaultShippingMethod === 'string') {
        conn.defaultShippingMethod = defaultShippingMethod.trim() || undefined;
      }
      if (
        syncInterval === 'manual' ||
        syncInterval === '15m' ||
        syncInterval === '30m' ||
        syncInterval === '1h' ||
        syncInterval === '6h' ||
        syncInterval === '12h' ||
        syncInterval === '24h'
      ) {
        conn.syncInterval = syncInterval;
      }
      if (typeof autoSyncEnabled === 'boolean') {
        conn.autoSyncEnabled = autoSyncEnabled;
      }
      conn.nextScheduledSyncAt =
        conn.autoSyncEnabled && conn.syncInterval !== 'manual'
          ? new Date(Date.now() + intervalToMs(conn.syncInterval)).toISOString()
          : null;
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId,
      action: `Updated configuration & encrypted credentials for ${supplier.name} (${testResult.connectionStatus})`,
      category: 'security',
      status: testResult.connected ? 'success' : 'warning',
      details: testResult.message || 'Credentials and platform configuration stored cleanly.'
    });
    writeDb(db);

    return res.json({
      success: true,
      testResult,
      bootstrap: buildBootstrapPayload(db, role)
    });
  });

  // 3. Test live supplier API connection (Never simulates fake success)
  app.post('/api/dropship/connections/:supplierId/test', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        error: `Role "${permissions.label}" is not authorized to test supplier connections.`
      });
    }

    const supplierId = req.params.supplierId as DropshipPlatform;
    const supplier = OFFICIAL_SUPPLIERS.find((s) => s.id === supplierId);
    if (!supplier) {
      return res.status(404).json({ error: 'Unknown supplier identifier.' });
    }

    const db = readDb();
    const creds = getDecryptedCredentialsForSupplier(db, supplierId);
    const adapter = getSupplierAdapter(supplierId);
    const result = await adapter.testConnection(creds);

    const conn = db.supplier_connections.find((c) => c.supplierId === supplierId);
    if (conn) {
      conn.connectionStatus = result.connectionStatus;
      conn.authStatus = result.authStatus;
      conn.lastTestedAt = new Date().toISOString();
      conn.lastError = result.connected ? null : result.message;
      conn.accountTier = result.accountTier;
    }

    if (result.refreshedAccessToken) {
      const nowIso = new Date().toISOString();
      const credRow = db.supplier_credentials.find((c) => c.supplierId === supplierId);
      if (credRow) {
        credRow.encryptedAccessToken = encryptSecret(result.refreshedAccessToken);
        credRow.tokenExpiresAt = result.tokenExpiresAt || null;
        credRow.updatedAt = nowIso;
      } else {
        db.supplier_credentials.push({
          supplierId,
          encryptedApiKey: creds.apiKey ? encryptSecret(creds.apiKey) : '',
          encryptedAppSecret: creds.appSecret ? encryptSecret(creds.appSecret) : '',
          encryptedAccessToken: encryptSecret(result.refreshedAccessToken),
          partnerGatewayUrl: creds.partnerGatewayUrl || '',
          accountId: creds.accountId || '',
          tokenExpiresAt: result.tokenExpiresAt || null,
          updatedAt: nowIso,
          updatedBy: actor
        });
      }
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId,
      action: `Connection test for ${supplier.name}: ${result.connectionStatus}`,
      category: 'auth',
      status: result.connected ? 'success' : 'warning',
      details: result.message
    });
    writeDb(db);

    return res.json({
      testResult: result,
      bootstrap: buildBootstrapPayload(db, role)
    });
  });


  // 4. Disconnect supplier & optionally purge stored secrets
  app.post('/api/dropship/connections/:supplierId/disconnect', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ error: 'Permission denied.' });
    }
    const supplierId = req.params.supplierId as DropshipPlatform;
    const clearSecrets = Boolean(req.body?.clearSecrets);
    const db = readDb();

    if (clearSecrets) {
      db.supplier_credentials = db.supplier_credentials.filter((c) => c.supplierId !== supplierId);
    }

    const conn = db.supplier_connections.find((c) => c.supplierId === supplierId);
    if (conn) {
      conn.connectionStatus = clearSecrets ? 'credentials_required' : 'disconnected';
      conn.authStatus = 'unauthenticated';
      conn.autoSyncEnabled = false;
      conn.nextScheduledSyncAt = null;
      conn.lastError = null;
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId,
      action: `Disconnected ${supplierId}${clearSecrets ? ' and purged credentials' : ''}`,
      category: 'auth',
      status: 'warning',
      details: 'Supplier integration marked disconnected by administrator.'
    });
    writeDb(db);
    return res.json({ bootstrap: buildBootstrapPayload(db, role) });
  });

  // 4b. AliExpress OAuth 2.0 Authorization URL & Callback / Code Exchange
  app.get('/api/dropship/aliexpress/oauth-url', (req, res) => {
    const db = readDb();
    const creds = getDecryptedCredentialsForSupplier(db, 'aliexpress');
    const appKey = creds.apiKey || process.env.ALIEXPRESS_APP_KEY?.trim() || '559402';
    const redirectUri =
      String(req.query.redirectUri || '').trim() ||
      'https://banglaxpress.store/api/dropshipping/aliexpress/callback';

    const authorizeUrl = `https://api-sg.aliexpress.com/oauth/authorize?response_type=code&force_auth=true&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&client_id=${encodeURIComponent(appKey)}`;

    return res.json({ authorizeUrl, redirectUri, clientId: appKey });
  });

  const handleAliExpressOAuthCallback = async (req: Request, res: Response) => {
    const code = String(req.query.code || '').trim();
    if (!code) {
      return res.status(400).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>AliExpress OAuth Callback – BanglaXpress</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;padding:40px;text-align:center;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;">
    <h2 style="color:#e31b23;margin-top:0;">Missing AliExpress Authorization Code</h2>
    <p style="color:#475569;font-size:14px;">No <code>?code=...</code> parameter was found in the callback URL.</p>
    <a href="/" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#006B3C;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;">Return to BanglaXpress</a>
  </div>
</body>
</html>`);
    }

    const db = readDb();
    const creds = getDecryptedCredentialsForSupplier(db, 'aliexpress');

    try {
      const tokenRes = await exchangeAliExpressOAuthCode(code, creds);
      const nowIso = new Date().toISOString();
      const existingIdx = db.supplier_credentials.findIndex((c) => c.supplierId === 'aliexpress');
      const existing = existingIdx >= 0 ? db.supplier_credentials[existingIdx] : null;

      const updatedRow = {
        supplierId: 'aliexpress' as const,
        encryptedApiKey:
          existing?.encryptedApiKey || (creds.apiKey ? encryptSecret(creds.apiKey) : ''),
        encryptedAppSecret:
          existing?.encryptedAppSecret ||
          (creds.appSecret ? encryptSecret(creds.appSecret) : ''),
        encryptedAccessToken: encryptSecret(tokenRes.accessToken),
        partnerGatewayUrl: existing?.partnerGatewayUrl || creds.partnerGatewayUrl || '',
        accountId: tokenRes.accountId || existing?.accountId || '',
        tokenExpiresAt: tokenRes.expireTime || null,
        updatedAt: nowIso,
        updatedBy: 'AliExpress OAuth Callback'
      };

      if (existingIdx >= 0) {
        db.supplier_credentials[existingIdx] = updatedRow;
      } else {
        db.supplier_credentials.push(updatedRow);
      }

      process.env.ALIEXPRESS_ACCESS_TOKEN = tokenRes.accessToken;

      const conn = db.supplier_connections.find((c) => c.supplierId === 'aliexpress');
      if (conn) {
        conn.connectionStatus = 'connected';
        conn.authStatus = 'oauth_token_active';
        conn.lastTestedAt = nowIso;
        conn.lastError = null;
        conn.accountTier = `AliExpress OAuth (${tokenRes.accountId || 'Authorized'})`;
      }

      appendAuditLog(db, {
        actor: 'AliExpress OAuth',
        actorRole: 'super_admin',
        supplierId: 'aliexpress',
        action: 'AliExpress OAuth 2.0 callback token exchange succeeded',
        category: 'auth',
        status: 'success',
        details: `Authorized AliExpress session${tokenRes.accountId ? ` for ${tokenRes.accountId}` : ''}.`
      });
      writeDb(db);

      return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>AliExpress Connected – BanglaXpress</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;padding:40px;text-align:center;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #d1fae5;border-radius:16px;padding:32px;box-shadow:0 4px 12px rgba(0,0,0,0.05);">
    <div style="width:48px;height:48px;border-radius:999px;background:#ecfdf5;color:#006B3C;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:24px;font-weight:bold;">✓</div>
    <h2 style="color:#0f172a;margin:0 0 8px;">AliExpress OAuth Connected!</h2>
    <p style="color:#475569;font-size:14px;line-height:1.5;">Your AliExpress Open Platform access token has been encrypted and stored in the BanglaXpress credential vault.</p>
    <a href="/" style="display:inline-block;margin-top:20px;padding:10px 22px;background:#006B3C;color:#fff;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">Return to BanglaXpress Admin Panel</a>
  </div>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: 'BX_ALIEXPRESS_OAUTH_SUCCESS' }, '*');
    }
  </script>
</body>
</html>`);
    } catch (err: any) {
      const msg = err?.message || 'AliExpress OAuth token exchange failed.';
      appendAuditLog(db, {
        actor: 'AliExpress OAuth',
        actorRole: 'super_admin',
        supplierId: 'aliexpress',
        action: 'AliExpress OAuth callback code exchange failed',
        category: 'auth',
        status: 'error',
        details: msg
      });
      writeDb(db);

      return res.status(400).send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>AliExpress OAuth Error – BanglaXpress</title></head>
<body style="font-family:system-ui,sans-serif;background:#f8fafc;padding:40px;text-align:center;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #fecdd3;border-radius:16px;padding:32px;">
    <h2 style="color:#e31b23;margin-top:0;">AliExpress OAuth Code Exchange Failed</h2>
    <p style="color:#334155;font-size:14px;line-height:1.5;">${msg}</p>
    <a href="/" style="display:inline-block;margin-top:16px;padding:10px 20px;background:#006B3C;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:13px;">Return to BanglaXpress Admin Panel</a>
  </div>
</body>
</html>`);
    }
  };

  app.get('/api/dropshipping/aliexpress/callback', handleAliExpressOAuthCallback);
  app.get('/api/dropship/aliexpress/callback', handleAliExpressOAuthCallback);

  app.post('/api/dropship/aliexpress/oauth-exchange', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        error: `Role "${permissions.label}" is not authorized to exchange supplier OAuth tokens.`
      });
    }

    const codeOrUrl = String(req.body?.code || req.body?.callbackUrl || '').trim();
    if (!codeOrUrl) {
      return res.status(400).json({
        error: 'Provide the AliExpress authorization code or callback URL containing ?code=...'
      });
    }

    const db = readDb();
    const creds = getDecryptedCredentialsForSupplier(db, 'aliexpress');

    try {
      const tokenRes = await exchangeAliExpressOAuthCode(codeOrUrl, creds);
      const nowIso = new Date().toISOString();
      const existingIdx = db.supplier_credentials.findIndex((c) => c.supplierId === 'aliexpress');
      const existing = existingIdx >= 0 ? db.supplier_credentials[existingIdx] : null;

      const updatedRow = {
        supplierId: 'aliexpress' as const,
        encryptedApiKey:
          existing?.encryptedApiKey || (creds.apiKey ? encryptSecret(creds.apiKey) : ''),
        encryptedAppSecret:
          existing?.encryptedAppSecret ||
          (creds.appSecret ? encryptSecret(creds.appSecret) : ''),
        encryptedAccessToken: encryptSecret(tokenRes.accessToken),
        partnerGatewayUrl: existing?.partnerGatewayUrl || creds.partnerGatewayUrl || '',
        accountId: tokenRes.accountId || existing?.accountId || '',
        tokenExpiresAt: tokenRes.expireTime || null,
        updatedAt: nowIso,
        updatedBy: actor
      };

      if (existingIdx >= 0) {
        db.supplier_credentials[existingIdx] = updatedRow;
      } else {
        db.supplier_credentials.push(updatedRow);
      }

      process.env.ALIEXPRESS_ACCESS_TOKEN = tokenRes.accessToken;

      const conn = db.supplier_connections.find((c) => c.supplierId === 'aliexpress');
      if (conn) {
        conn.connectionStatus = 'connected';
        conn.authStatus = 'oauth_token_active';
        conn.lastTestedAt = nowIso;
        conn.lastError = null;
        conn.accountTier = `AliExpress OAuth (${tokenRes.accountId || 'Authorized'})`;
      }

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: 'aliexpress',
        action: 'Exchanged AliExpress OAuth code for live access_token',
        category: 'auth',
        status: 'success',
        details: `AliExpress OAuth token encrypted and stored${tokenRes.accountId ? ` (Account: ${tokenRes.accountId})` : ''}.`
      });
      writeDb(db);

      return res.json({
        success: true,
        accountId: tokenRes.accountId,
        tokenExpiresAt: tokenRes.expireTime,
        bootstrap: buildBootstrapPayload(db, role)
      });
    } catch (err) {
      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: 'aliexpress',
        action: 'AliExpress OAuth code exchange failed',
        category: 'auth',
        status: 'error',
        details: err instanceof Error ? err.message : 'OAuth exchange error'
      });
      writeDb(db);
      return sendError(res, err, 400);
    }
  });

  // 5. Product Import Preview (URL / Product ID)
  app.post('/api/dropship/import/preview', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Role lacks product import permissions.' });
    }

    const { url, supplierProductId, supplierId: explicitSupplier } = req.body || {};
    const rawUrlCandidate =
      typeof url === 'string' && url.trim()
        ? url.trim()
        : typeof supplierProductId === 'string' &&
          /(?:https?:\/\/|cjdropship|aliexpress|alibaba|1688|taobao|tmall|\.html)/i.test(supplierProductId)
        ? supplierProductId.trim()
        : '';
    const detectedFromUrl = rawUrlCandidate ? detectMarketplaceFromUrl(rawUrlCandidate) : null;
    const supplierId = (explicitSupplier || detectedFromUrl) as DropshipPlatform | null;

    if (!supplierId) {
      return res.status(400).json({
        error: 'Could not identify supplier marketplace from the URL. Select a supplier marketplace explicitly.'
      });
    }

    const db = readDb();
    try {
      const creds = getDecryptedCredentialsForSupplier(db, supplierId);
      const adapter = getSupplierAdapter(supplierId);
      const supplierProduct = await adapter.fetchProductByUrlOrId(
        { url, supplierProductId },
        creds
      );

      const rule = selectApplicablePricingRule(supplierId, 'Home & Kitchen', db.pricing_rules);
      const pricingPreview = computeBangladeshPricing({
        supplierPrice: supplierProduct.originalPrice,
        supplierCurrency: supplierProduct.currency,
        confirmedIntlShippingSourceCurrency: supplierProduct.shippingCostEstimated,
        shippingCurrency: supplierProduct.shippingCostCurrency,
        rule,
        rates: db.exchange_rates
      });

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId,
        action: `Fetched product preview (${supplierProduct.supplierProductId})`,
        category: 'import',
        status: 'success',
        details: `${supplierProduct.title} retrieved via ${supplierProduct.dataSource}`
      });
      writeDb(db);

      return res.json({ supplierProduct, pricingPreview, detectedPlatform: supplierId });
    } catch (err) {
      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId,
        action: `Product preview failed (${url || supplierProductId || 'N/A'})`,
        category: 'import',
        status: 'error',
        details: err instanceof Error ? err.message : 'Adapter fetch error'
      });
      writeDb(db);
      return sendError(res, err, 400);
    }
  });

  // 6. Supplier Product Search via authorized API
  app.post('/api/dropship/import/search', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Role lacks product search/import permissions.' });
    }

    const { supplierId, query, category, page, pageSize } = req.body || {};
    if (!supplierId) {
      return res.status(400).json({ error: 'supplierId is required.' });
    }

    const db = readDb();
    try {
      const creds = getDecryptedCredentialsForSupplier(db, supplierId as DropshipPlatform);
      const adapter = getSupplierAdapter(supplierId as DropshipPlatform);
      const searchResult = await adapter.searchProducts(
        { query: String(query || ''), category, page, pageSize },
        creds
      );

      const rule = selectApplicablePricingRule(
        supplierId as DropshipPlatform,
        category || 'Home & Kitchen',
        db.pricing_rules
      );

      const enriched = searchResult.products.map((sp) => ({
        supplierProduct: sp,
        pricingPreview: computeBangladeshPricing({
          supplierPrice: sp.originalPrice,
          supplierCurrency: sp.currency,
          confirmedIntlShippingSourceCurrency: sp.shippingCostEstimated,
          shippingCurrency: sp.shippingCostCurrency,
          rule,
          rates: db.exchange_rates
        })
      }));

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId,
        action: `Supplier catalog search ("${query || ''}")`,
        category: 'import',
        status: 'success',
        details: `Returned ${enriched.length} records (total ${searchResult.total}).`
      });
      writeDb(db);

      return res.json({
        results: enriched,
        total: searchResult.total,
        page: searchResult.page,
        pageSize: searchResult.pageSize
      });
    } catch (err) {
      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId,
        action: `Supplier search failed ("${query || ''}")`,
        category: 'import',
        status: 'error',
        details: err instanceof Error ? err.message : 'Search error'
      });
      writeDb(db);
      return sendError(res, err, 400);
    }
  });

  // 7. Commit Product Import into Draft / Pending Approval queue (NEVER auto-publishes)
  app.post('/api/dropship/import/commit', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Role lacks product import permissions.' });
    }

    const {
      supplierProduct,
      category = 'Home & Kitchen',
      brand,
      approvalStatus = 'draft',
      pricingPreset = 'percentage_markup',
      manualOverridePriceBDT = null
    } = req.body as {
      supplierProduct: SupplierProductRecord;
      category?: string;
      brand?: string;
      approvalStatus?: 'draft' | 'pending_approval';
      pricingPreset?: PricingPreset;
      manualOverridePriceBDT?: number | null;
    };

    if (!supplierProduct || !supplierProduct.supplierId || !supplierProduct.supplierProductId) {
      return res.status(400).json({ error: 'Valid supplierProduct payload is required.' });
    }

    const db = readDb();
    // Enforce uniqueness mapping (supplierId + supplierProductId)
    const existingSupplierIdx = db.supplier_products.findIndex(
      (sp) =>
        sp.supplierId === supplierProduct.supplierId &&
        sp.supplierProductId === supplierProduct.supplierProductId
    );
    if (existingSupplierIdx >= 0) {
      db.supplier_products[existingSupplierIdx] = supplierProduct;
    } else {
      db.supplier_products.unshift(supplierProduct);
    }

    const safeStatus: 'draft' | 'pending_approval' =
      approvalStatus === 'pending_approval' ? 'pending_approval' : 'draft';

    const rule = selectApplicablePricingRule(supplierProduct.supplierId, category, db.pricing_rules);
    const pricing = computeBangladeshPricing({
      supplierPrice: supplierProduct.originalPrice,
      supplierCurrency: supplierProduct.currency,
      confirmedIntlShippingSourceCurrency: supplierProduct.shippingCostEstimated,
      shippingCurrency: supplierProduct.shippingCostCurrency,
      rule,
      rates: db.exchange_rates,
      presetOverride: pricingPreset,
      manualOverridePriceBDT
    });

    const now = new Date().toISOString();
    const existingImported = db.imported_products.find(
      (ip) =>
        ip.supplierId === supplierProduct.supplierId &&
        ip.supplierProductId === supplierProduct.supplierProductId
    );

    const record: ImportedProductRecord = existingImported
      ? {
          ...existingImported,
          title: supplierProduct.title,
          description: supplierProduct.description,
          images: supplierProduct.images,
          thumbnailUrl: existingImported.thumbnailUrl || supplierProduct.images[0] || '',
          variants: supplierProduct.variants,
          specifications: { ...supplierProduct.specifications, ...existingImported.specifications },
          pricing,
          availableStock: supplierProduct.availableStock,
          updatedAt: now
        }
      : {
          id: `imp-${supplierProduct.supplierId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          bxProductId: null,
          supplierProductRecordId: supplierProduct.id,
          supplierId: supplierProduct.supplierId,
          supplierProductId: supplierProduct.supplierProductId,
          supplierProductUrl: supplierProduct.supplierProductUrl,
          title: supplierProduct.title,
          banglaTitle: '',
          description: supplierProduct.description,
          banglaDescription: '',
          shortDescription: supplierProduct.description.slice(0, 180),
          seoMetaTitle: supplierProduct.title,
          seoMetaDescription: supplierProduct.description.slice(0, 155),
          faqs: [],
          specifications: supplierProduct.specifications || {},
          category,
          brand: brand || supplierProduct.supplierName || 'BanglaXpress Import',
          sku: supplierProduct.sku || `${supplierProduct.supplierId.toUpperCase()}-${supplierProduct.supplierProductId}`,
          images: supplierProduct.images || [],
          thumbnailUrl: supplierProduct.images?.[0] || '',
          videoUrl: supplierProduct.videoUrl,
          tags: [supplierProduct.supplierId, 'dropship'],
          variants: supplierProduct.variants || [],
          approvalStatus: safeStatus,
          fulfilmentMethod:
            supplierProduct.supplierId === '1688' ||
            supplierProduct.supplierId === 'taobao' ||
            supplierProduct.supplierId === 'tmall' ||
            supplierProduct.supplierId === 'alibaba'
              ? 'sourcing_local_fulfilment'
              : 'traditional_dropshipping',
          forwardingAgentName: '',
          pricingPreset,
          lockSellingPrice: false,
          pricing,
          stockPreference: 'sync_with_supplier',
          availableStock: supplierProduct.availableStock,
          syncStatus: supplierProduct.dataSource === 'manual_entry' ? 'never_synced' : 'synced',
          lastSyncedAt: supplierProduct.retrievedAt,
          createdAt: now,
          updatedAt: now,
          publishedAt: null,
          approvedBy: null
        };

    if (!existingImported) {
      db.imported_products.unshift(record);
    } else {
      const idx = db.imported_products.findIndex((p) => p.id === existingImported.id);
      db.imported_products[idx] = record;
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: supplierProduct.supplierId,
      action: `Imported product to ${safeStatus} queue (${record.sku})`,
      category: 'import',
      status: 'success',
      details: `${record.title} queued for admin review before store publishing.`
    });

    recomputeConnectionCounters(db);
    writeDb(db);
    return res.json({ importedProduct: record, bootstrap: buildBootstrapPayload(db, role) });
  });

  // 8. Bulk Import (Authorized feed/batch query with per-item progress & error report)
  app.post('/api/dropship/import/bulk', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Role lacks bulk import permissions.' });
    }

    const { items, defaultCategory = 'Home & Kitchen' } = req.body as {
      items: Array<{ url?: string; supplierProductId?: string; supplierId?: DropshipPlatform }>;
      defaultCategory?: string;
    };

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Provide at least one URL or Product ID.' });
    }

    const db = readDb();
    const report: Array<{
      input: string;
      supplierId: string;
      status: 'imported' | 'error';
      importedProductId?: string;
      title?: string;
      error?: string;
    }> = [];

    for (const entry of items.slice(0, 50)) {
      const inputStr = (entry.url || entry.supplierProductId || '').trim();
      const detected = entry.supplierId || (entry.url ? detectMarketplaceFromUrl(entry.url) : null);

      if (!detected) {
        report.push({
          input: inputStr,
          supplierId: 'unknown',
          status: 'error',
          error: 'Could not detect marketplace from URL.'
        });
        continue;
      }

      try {
        const creds = getDecryptedCredentialsForSupplier(db, detected);
        const adapter = getSupplierAdapter(detected);
        const sp = await adapter.fetchProductByUrlOrId(
          { url: entry.url, supplierProductId: entry.supplierProductId },
          creds
        );

        const rule = selectApplicablePricingRule(detected, defaultCategory, db.pricing_rules);
        const pricing = computeBangladeshPricing({
          supplierPrice: sp.originalPrice,
          supplierCurrency: sp.currency,
          confirmedIntlShippingSourceCurrency: sp.shippingCostEstimated,
          shippingCurrency: sp.shippingCostCurrency,
          rule,
          rates: db.exchange_rates
        });

        const now = new Date().toISOString();
        const rec: ImportedProductRecord = {
          id: `imp-${detected}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          bxProductId: null,
          supplierProductRecordId: sp.id,
          supplierId: detected,
          supplierProductId: sp.supplierProductId,
          supplierProductUrl: sp.supplierProductUrl,
          title: sp.title,
          description: sp.description,
          shortDescription: sp.description.slice(0, 180),
          seoMetaTitle: sp.title,
          seoMetaDescription: sp.description.slice(0, 155),
          faqs: [],
          specifications: sp.specifications || {},
          category: defaultCategory,
          brand: sp.supplierName || 'BanglaXpress Import',
          sku: sp.sku,
          images: sp.images,
          thumbnailUrl: sp.images[0] || '',
          videoUrl: sp.videoUrl,
          tags: [detected, 'dropship', 'bulk-import'],
          variants: sp.variants,
          approvalStatus: 'draft',
          pricingPreset: 'percentage_markup',
          lockSellingPrice: false,
          pricing,
          stockPreference: 'sync_with_supplier',
          availableStock: sp.availableStock,
          syncStatus: 'synced',
          lastSyncedAt: sp.retrievedAt,
          createdAt: now,
          updatedAt: now,
          publishedAt: null,
          approvedBy: null
        };

        db.supplier_products.unshift(sp);
        db.imported_products.unshift(rec);
        report.push({
          input: inputStr,
          supplierId: detected,
          status: 'imported',
          importedProductId: rec.id,
          title: rec.title
        });
      } catch (err: any) {
        report.push({
          input: inputStr,
          supplierId: detected,
          status: 'error',
          error: err?.message || 'Adapter fetch failed'
        });
      }
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Bulk import completed (${report.filter((r) => r.status === 'imported').length}/${items.length} succeeded)`,
      category: 'import',
      status: report.some((r) => r.status === 'error') ? 'warning' : 'success',
      details: `Processed ${report.length} items into draft queue.`
    });

    recomputeConnectionCounters(db);
    writeDb(db);
    return res.json({ report, bootstrap: buildBootstrapPayload(db, role) });
  });

  // 9. Edit & Approve/Publish Imported Product
  app.patch('/api/dropship/imported/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    const id = req.params.id;
    const body = req.body || {};

    const wantsPublish = body.approvalStatus === 'published';
    if (wantsPublish && !permissions.canPublishProducts) {
      return res.status(403).json({
        error: `Role "${permissions.label}" cannot publish dropshipping products to the live storefront.`
      });
    }
    if (!wantsPublish && !permissions.canImportAndEditProducts && !permissions.canManagePricingAndFinance) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const db = readDb();
    const idx = db.imported_products.findIndex((p) => p.id === id);
    if (idx < 0) {
      return res.status(404).json({ error: 'Imported product record not found.' });
    }

    const current = db.imported_products[idx];
    const nextCategory = body.category ?? current.category;
    const nextPreset: PricingPreset = body.pricingPreset ?? current.pricingPreset;
    const nextManualOverride =
      body.manualOverridePriceBDT !== undefined
        ? body.manualOverridePriceBDT
        : current.pricing.manualOverridePriceBDT;

    const rule = selectApplicablePricingRule(current.supplierId, nextCategory, db.pricing_rules);
    const recalculated = computeBangladeshPricing({
      supplierPrice: current.pricing.supplierPrice,
      supplierCurrency: current.pricing.supplierCurrency,
      rule,
      rates: db.exchange_rates,
      presetOverride: nextPreset,
      manualOverridePriceBDT: nextManualOverride
    });

    const now = new Date().toISOString();
    const updated: ImportedProductRecord = {
      ...current,
      ...body,
      category: nextCategory,
      pricingPreset: nextPreset,
      pricing: body.pricing ? { ...recalculated, ...body.pricing } : recalculated,
      updatedAt: now,
      publishedAt:
        body.approvalStatus === 'published'
          ? current.publishedAt || now
          : body.approvalStatus === 'draft' || body.approvalStatus === 'pending_approval'
          ? null
          : current.publishedAt,
      approvedBy:
        body.approvalStatus === 'published' ? actor : current.approvedBy
    };

    db.imported_products[idx] = updated;

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: updated.supplierId,
      action:
        body.approvalStatus === 'published'
          ? `Approved & Published "${updated.title}" to BanglaXpress Store`
          : `Updated imported product "${updated.title}" (${updated.approvalStatus})`,
      category: body.approvalStatus === 'published' ? 'publish' : 'import',
      status: 'success',
      details: `SKU: ${updated.sku} · Final Price: ৳${updated.pricing.finalSellingPriceBDT}`
    });

    recomputeConnectionCounters(db);
    invalidateSitemapCache();
    writeDb(db);
    return res.json({ importedProduct: updated, bootstrap: buildBootstrapPayload(db, role) });
  });

  app.delete('/api/dropship/imported/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Permission denied.' });
    }
    const db = readDb();
    const found = db.imported_products.find((p) => p.id === req.params.id);
    if (!found) return res.status(404).json({ error: 'Not found.' });

    db.imported_products = db.imported_products.filter((p) => p.id !== req.params.id);
    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: found.supplierId,
      action: `Removed imported product ${found.sku}`,
      category: 'import',
      status: 'warning',
      details: found.title
    });
    recomputeConnectionCounters(db);
    invalidateSitemapCache();
    writeDb(db);
    return res.json({ bootstrap: buildBootstrapPayload(db, role) });
  });

  // 10. Configurable Exchange Rates & Bangladesh Landed Pricing Rules
  app.post('/api/dropship/pricing/rates', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance) {
      return res.status(403).json({ error: 'Finance or Super Admin role required to modify FX rates.' });
    }
    const { usdRate, cnyRate } = req.body || {};
    const db = readDb();
    const now = new Date().toISOString();

    if (typeof usdRate === 'number' && usdRate > 0) {
      const idx = db.exchange_rates.findIndex((r) => r.currency === 'USD');
      const row = { currency: 'USD' as const, rateToBDT: usdRate, source: 'manual_admin' as const, updatedAt: now, updatedBy: actor };
      if (idx >= 0) db.exchange_rates[idx] = row;
      else db.exchange_rates.push(row);
    }
    if (typeof cnyRate === 'number' && cnyRate > 0) {
      const idx = db.exchange_rates.findIndex((r) => r.currency === 'CNY');
      const row = { currency: 'CNY' as const, rateToBDT: cnyRate, source: 'manual_admin' as const, updatedAt: now, updatedBy: actor };
      if (idx >= 0) db.exchange_rates[idx] = row;
      else db.exchange_rates.push(row);
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated FX Rates (USD=${usdRate}, CNY=${cnyRate})`,
      category: 'pricing',
      status: 'success',
      details: 'Exchange rates persisted for subsequent landed cost calculations.'
    });
    writeDb(db);
    return res.json({ bootstrap: buildBootstrapPayload(db, role) });
  });

  app.post('/api/dropship/pricing/rules', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance) {
      return res.status(403).json({ error: 'Finance or Super Admin role required to modify pricing rules.' });
    }
    const ruleInput = req.body as Partial<PricingRuleRecord>;
    const db = readDb();
    const now = new Date().toISOString();

    const id = ruleInput.id || `rule-${Date.now()}`;
    const nextRule: PricingRuleRecord = {
      id,
      name: ruleInput.name || 'Custom Pricing Rule',
      scope: ruleInput.scope || 'global',
      supplierId: ruleInput.supplierId,
      category: ruleInput.category,
      preset: ruleInput.preset || 'percentage_markup',
      markupPercent: Number(ruleInput.markupPercent ?? 35),
      fixedMarkupBDT: Number(ruleInput.fixedMarkupBDT ?? 250),
      targetProfitBDT: Number(ruleInput.targetProfitBDT ?? 400),
      internationalShippingPerUnitBDT: Number(ruleInput.internationalShippingPerUnitBDT ?? 220),
      domesticLogisticsBDT: Number(ruleInput.domesticLogisticsBDT ?? 80),
      customsDutyPercent: Number(ruleInput.customsDutyPercent ?? 8),
      paymentProcessingPercent: Number(ruleInput.paymentProcessingPercent ?? 2),
      operationalCostBDT: Number(ruleInput.operationalCostBDT ?? 60),
      minimumProfitMarginPercent: Number(ruleInput.minimumProfitMarginPercent ?? 18),
      roundToNearestBDT: (ruleInput.roundToNearestBDT as 1 | 10 | 50 | 90) || 10,
      compareAtMultiplier: Number(ruleInput.compareAtMultiplier ?? 1.25),
      isActive: ruleInput.isActive ?? true,
      updatedAt: now
    };

    const existingIdx = db.pricing_rules.findIndex((r) => r.id === id);
    if (existingIdx >= 0) db.pricing_rules[existingIdx] = nextRule;
    else db.pricing_rules.unshift(nextRule);

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: nextRule.supplierId,
      action: `Saved pricing rule "${nextRule.name}" (${nextRule.scope})`,
      category: 'pricing',
      status: 'success',
      details: `Preset: ${nextRule.preset} · Min margin: ${nextRule.minimumProfitMarginPercent}%`
    });
    writeDb(db);
    return res.json({ rule: nextRule, bootstrap: buildBootstrapPayload(db, role) });
  });

  app.post('/api/dropship/pricing/recalculate-all', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance) {
      return res.status(403).json({ error: 'Permission denied.' });
    }
    const db = readDb();
    let updatedCount = 0;

    db.imported_products = db.imported_products.map((item) => {
      if (item.lockSellingPrice) return item;
      const rule = selectApplicablePricingRule(item.supplierId, item.category, db.pricing_rules);
      const nextPricing = computeBangladeshPricing({
        supplierPrice: item.pricing.supplierPrice,
        supplierCurrency: item.pricing.supplierCurrency,
        rule,
        rates: db.exchange_rates,
        presetOverride: item.pricingPreset,
        manualOverridePriceBDT: item.pricing.manualOverridePriceBDT
      });
      updatedCount++;
      return {
        ...item,
        pricing: nextPricing,
        updatedAt: new Date().toISOString()
      };
    });

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Recalculated prices for ${updatedCount} unlocked imported products`,
      category: 'pricing',
      status: 'success',
      details: 'Price-locked products preserved automatically.'
    });
    writeDb(db);
    return res.json({ updatedCount, bootstrap: buildBootstrapPayload(db, role) });
  });

  // 11. Live Price & Inventory Synchronization
  app.post('/api/dropship/sync/run', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory) {
      return res.status(403).json({ error: 'Role lacks inventory synchronization permission.' });
    }

    const supplierId = req.body?.supplierId as DropshipPlatform;
    if (!supplierId) {
      return res.status(400).json({ error: 'supplierId is required.' });
    }

    try {
      const syncLog = await runSupplierSyncJob({
        supplierId,
        trigger: 'manual',
        actor,
        actorRole: role
      });
      const db = readDb();
      return res.json({ syncLog, bootstrap: buildBootstrapPayload(db, role) });
    } catch (err) {
      return sendError(res, err, 409);
    }
  });

  app.post('/api/dropship/sync/schedule', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory) {
      return res.status(403).json({ error: 'Role lacks schedule configuration permission.' });
    }

    const { supplierId, syncInterval, autoSyncEnabled } = req.body as {
      supplierId: DropshipPlatform;
      syncInterval: SyncIntervalOption;
      autoSyncEnabled: boolean;
    };

    const supplierDef = OFFICIAL_SUPPLIERS.find((s) => s.id === supplierId);
    if (!supplierDef) return res.status(404).json({ error: 'Supplier not found.' });

    if (!supplierDef.capabilities.supportedSyncIntervals.includes(syncInterval)) {
      return res.status(400).json({
        error: `Interval "${syncInterval}" violates ${supplierDef.name} API rate-limit policy. Allowed intervals: ${supplierDef.capabilities.supportedSyncIntervals.join(', ')}.`
      });
    }

    const db = readDb();
    const conn = db.supplier_connections.find((c) => c.supplierId === supplierId);
    if (conn) {
      conn.syncInterval = syncInterval;
      conn.autoSyncEnabled = Boolean(autoSyncEnabled) && syncInterval !== 'manual';
      const ms = intervalToMs(syncInterval);
      conn.nextScheduledSyncAt =
        conn.autoSyncEnabled && ms ? new Date(Date.now() + ms).toISOString() : null;
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId,
      action: `Updated sync schedule for ${supplierDef.name}: ${syncInterval} (${autoSyncEnabled ? 'Active' : 'Manual'})`,
      category: 'sync',
      status: 'success',
      details: supplierDef.rateLimitNote
    });
    writeDb(db);
    return res.json({ bootstrap: buildBootstrapPayload(db, role) });
  });

  // 12. Supplier Order Management (Sync from BanglaXpress store orders -> awaiting approval, NEVER auto-places!)
  app.post('/api/dropship/orders/from-store', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const { storeOrders } = req.body as { storeOrders: Order[] };
    if (!Array.isArray(storeOrders)) {
      return res.status(400).json({ error: 'storeOrders array is required.' });
    }

    const db = readDb();
    let createdCount = 0;

    for (const bxOrder of storeOrders) {
      // Group dropship line items by supplierId
      const grouped = new Map<DropshipPlatform, ImportedProductRecord[]>();
      const matchedItems = new Map<DropshipPlatform, Array<{ bxItem: Order['items'][number]; imp: ImportedProductRecord }>>();

      for (const item of bxOrder.items) {
        const imp = db.imported_products.find(
          (p) =>
            p.bxProductId === item.productId ||
            p.sku.toLowerCase() === item.productId.toLowerCase()
        );
        if (!imp) continue;
        const arr = matchedItems.get(imp.supplierId) || [];
        arr.push({ bxItem: item, imp });
        matchedItems.set(imp.supplierId, arr);
        grouped.set(imp.supplierId, [...(grouped.get(imp.supplierId) || []), imp]);
      }

      for (const [supplierId, pairs] of matchedItems.entries()) {
        const exists = db.supplier_orders.some(
          (so) => so.bxOrderId === bxOrder.id && so.supplierId === supplierId
        );
        if (exists) continue;

        const supplierDef = OFFICIAL_SUPPLIERS.find((s) => s.id === supplierId)!;
        const soId = `SO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const items = pairs.map(({ bxItem, imp }, idx) => ({
          id: `soi-${soId}-${idx}`,
          supplierOrderId: soId,
          importedProductId: imp.id,
          bxProductId: bxItem.productId,
          supplierProductId: imp.supplierProductId,
          supplierVariantId: imp.variants[0]?.supplierVariantId,
          sku: imp.sku,
          productName: bxItem.name,
          variantLabel: [bxItem.color, bxItem.size].filter(Boolean).join(' / ') || undefined,
          image: bxItem.image || imp.thumbnailUrl,
          quantity: bxItem.quantity,
          supplierUnitPrice: imp.pricing.supplierPrice,
          supplierCurrency: imp.pricing.supplierCurrency,
          convertedUnitCostBDT: imp.pricing.convertedCostBDT,
          bxSellingUnitPriceBDT: bxItem.price
        }));

        const supplierSubtotal = items.reduce(
          (sum, it) => sum + it.supplierUnitPrice * it.quantity,
          0
        );
        const totalSupplierCostBDT = pairs.reduce(
          (sum, { bxItem, imp }) => sum + imp.pricing.estimatedLandedCostBDT * bxItem.quantity,
          0
        );
        const bxCustomerTotalBDT = items.reduce(
          (sum, it) => sum + it.bxSellingUnitPriceBDT * it.quantity,
          0
        );

        const newOrder: SupplierOrderRecord = {
          id: soId,
          bxOrderId: bxOrder.id,
          customerName: bxOrder.customerName,
          shippingCityDistrict: `${bxOrder.district}, ${bxOrder.cityDivision}`,
          supplierId,
          supplierName: supplierDef.name,
          externalSupplierOrderId: null,
          status: 'awaiting_approval',
          submissionMode: supplierDef.capabilities.autoOrderSubmit
            ? 'api_supported'
            : 'manual_purchasing_required',
          supplierSubtotal,
          supplierShippingFee: 0,
          supplierCurrency: pairs[0].imp.pricing.supplierCurrency,
          exchangeRateUsed: pairs[0].imp.pricing.exchangeRateUsed,
          totalSupplierCostBDT,
          bxCustomerTotalBDT,
          estimatedGrossProfitBDT: bxCustomerTotalBDT - totalSupplierCostBDT,
          items,
          approvedBy: null,
          approvedAt: null,
          submittedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        db.supplier_orders.unshift(newOrder);
        createdCount++;
      }
    }

    if (createdCount > 0) {
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: `Queued ${createdCount} customer order(s) for admin supplier purchase approval`,
        category: 'order',
        status: 'success',
        details: 'Orders remain in awaiting_approval until explicitly authorized by an Order Manager or Super Admin.'
      });
      recomputeConnectionCounters(db);
      writeDb(db);
    }

    return res.json({ createdCount, bootstrap: buildBootstrapPayload(db, role) });
  });

  app.post('/api/dropship/orders/:id/approve-and-submit', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders) {
      return res.status(403).json({ error: 'Order Manager or Super Admin role required.' });
    }

    const db = readDb();
    const idx = db.supplier_orders.findIndex((o) => o.id === req.params.id);
    if (idx < 0) return res.status(404).json({ error: 'Supplier order not found.' });

    const order = db.supplier_orders[idx];
    const { mode, manualExternalOrderId, shippingAddress, notes } = req.body as {
      mode: 'api' | 'manual';
      manualExternalOrderId?: string;
      shippingAddress?: { customerName: string; phone: string; address: string; city: string };
      notes?: string;
    };

    const now = new Date().toISOString();
    order.approvedBy = actor;
    order.approvedAt = now;
    if (notes) order.notes = notes;

    if (mode === 'manual') {
      if (!manualExternalOrderId?.trim()) {
        return res.status(400).json({
          error: 'Enter the external Supplier Order / PO ID generated when placing the manual purchase.'
        });
      }
      order.externalSupplierOrderId = manualExternalOrderId.trim();
      order.status = 'supplier_order_submitted';
      order.submittedAt = now;
      order.lastError = null;
      order.updatedAt = now;

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: order.supplierId,
        action: `Approved & recorded manual supplier PO #${order.externalSupplierOrderId} for BX Order #${order.bxOrderId}`,
        category: 'order',
        status: 'success',
        details: 'Manual purchasing workflow authorized and linked.'
      });
      writeDb(db);
      return res.json({ supplierOrder: order, bootstrap: buildBootstrapPayload(db, role) });
    }

    try {
      const creds = getDecryptedCredentialsForSupplier(db, order.supplierId);
      const adapter = getSupplierAdapter(order.supplierId);
      const submitRes = await adapter.submitOrder(
        order,
        {
          customerName: shippingAddress?.customerName || order.customerName,
          phone: shippingAddress?.phone || '01700000000',
          address: shippingAddress?.address || order.shippingCityDistrict,
          city: shippingAddress?.city || 'Dhaka',
          countryCode: 'BD'
        },
        creds
      );

      if (submitRes.manualRequired || !submitRes.submitted) {
        order.status = 'pending_supplier_purchase';
        order.lastError = submitRes.statusMessage;
        order.updatedAt = now;
      } else {
        order.externalSupplierOrderId = submitRes.externalSupplierOrderId || null;
        order.status = 'supplier_order_submitted';
        order.submittedAt = now;
        order.lastError = null;
        order.updatedAt = now;
      }

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: order.supplierId,
        action: `Authorized API order submission for BX Order #${order.bxOrderId}`,
        category: 'order',
        status: submitRes.submitted ? 'success' : 'warning',
        details: submitRes.statusMessage
      });
      writeDb(db);
      return res.json({ supplierOrder: order, submitResult: submitRes, bootstrap: buildBootstrapPayload(db, role) });
    } catch (err: any) {
      order.lastError = err?.message || 'API order submission failed';
      order.updatedAt = now;
      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: order.supplierId,
        action: `Supplier API order submission failed for BX Order #${order.bxOrderId}`,
        category: 'order',
        status: 'error',
        details: order.lastError
      });
      writeDb(db);
      return sendError(res, err, 400);
    }
  });

  app.patch('/api/dropship/orders/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders) {
      return res.status(403).json({ error: 'Permission denied.' });
    }
    const db = readDb();
    const order = db.supplier_orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Supplier order not found.' });

    const { status, externalSupplierOrderId, notes } = req.body as {
      status?: SupplierOrderWorkflowStatus;
      externalSupplierOrderId?: string;
      notes?: string;
    };

    if (status) order.status = status;
    if (externalSupplierOrderId !== undefined) order.externalSupplierOrderId = externalSupplierOrderId;
    if (notes !== undefined) order.notes = notes;
    order.updatedAt = new Date().toISOString();

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: order.supplierId,
      action: `Updated supplier order ${order.id} status to ${order.status}`,
      category: 'order',
      status: 'success',
      details: `BX Order #${order.bxOrderId}`
    });
    writeDb(db);
    return res.json({ supplierOrder: order, bootstrap: buildBootstrapPayload(db, role) });
  });

  // 13. Shipment Tracking Management
  app.post('/api/dropship/shipments/:orderId/tracking', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const db = readDb();
    const order = db.supplier_orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Supplier order not found.' });

    const {
      trackingNumber,
      courierName,
      shippingMethod,
      dispatchDate,
      estimatedArrival,
      currentStatus = 'in_transit',
      eventLocation,
      eventDescription
    } = req.body || {};

    if (!trackingNumber?.trim()) {
      return res.status(400).json({ error: 'Tracking number is required.' });
    }

    const existing = db.supplier_shipments.find((s) => s.supplierOrderId === order.id);
    const now = new Date().toISOString();
    const event = {
      id: `evt-${Date.now()}`,
      shipmentId: existing?.id || `shp-${order.id}`,
      timestamp: now,
      location: eventLocation || 'Supplier Warehouse / Hub',
      statusLabel: String(currentStatus).replace(/_/g, ' '),
      description: eventDescription || `Tracking #${trackingNumber.trim()} recorded by ${actor}.`,
      source: 'manual_entry' as const
    };

    if (existing) {
      existing.trackingNumber = trackingNumber.trim();
      existing.courierName = courierName || existing.courierName;
      existing.shippingMethod = shippingMethod || existing.shippingMethod;
      existing.dispatchDate = dispatchDate || existing.dispatchDate;
      existing.estimatedArrival = estimatedArrival !== undefined ? estimatedArrival : existing.estimatedArrival;
      existing.currentStatus = currentStatus;
      existing.events.unshift(event);
      existing.updatedAt = now;
    } else {
      const shipment: SupplierShipmentRecord = {
        id: `shp-${order.id}`,
        supplierOrderId: order.id,
        bxOrderId: order.bxOrderId,
        externalSupplierOrderId: order.externalSupplierOrderId,
        supplierId: order.supplierId,
        supplierName: order.supplierName,
        trackingNumber: trackingNumber.trim(),
        courierName: courierName || 'International Air Express',
        shippingMethod: shippingMethod || 'Standard Cross-Border',
        dispatchDate: dispatchDate || now,
        estimatedArrival: estimatedArrival || null,
        currentStatus,
        trackingSource: 'manual_entry',
        events: [event],
        updatedAt: now
      };
      db.supplier_shipments.unshift(shipment);
    }

    order.status = currentStatus === 'delivered' ? 'delivered' : 'in_transit';
    order.updatedAt = now;

    appendAuditLog(db, {
      actor,
      actorRole: role,
      supplierId: order.supplierId,
      action: `Recorded tracking #${trackingNumber.trim()} for BX Order #${order.bxOrderId}`,
      category: 'tracking',
      status: 'success',
      details: `${courierName || 'Courier'} · Status: ${currentStatus}`
    });
    writeDb(db);
    return res.json({ bootstrap: buildBootstrapPayload(db, role) });
  });

  app.post('/api/dropship/shipments/:orderId/refresh', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const db = readDb();
    const shipment = db.supplier_shipments.find((s) => s.supplierOrderId === req.params.orderId);
    if (!shipment) return res.status(404).json({ error: 'No shipment tracking record exists yet.' });

    try {
      const creds = getDecryptedCredentialsForSupplier(db, shipment.supplierId);
      const adapter = getSupplierAdapter(shipment.supplierId);
      const live = await adapter.getShipmentTracking(shipment.trackingNumber, creds);

      shipment.courierName = live.courierName || shipment.courierName;
      shipment.currentStatus = live.currentStatus;
      shipment.estimatedArrival = live.estimatedArrival;
      shipment.trackingSource = 'supplier_api';
      shipment.events = live.events.map((e, i) => ({
        ...e,
        id: `evt-api-${Date.now()}-${i}`,
        shipmentId: shipment.id
      }));
      shipment.updatedAt = new Date().toISOString();

      appendAuditLog(db, {
        actor,
        actorRole: role,
        supplierId: shipment.supplierId,
        action: `Refreshed live API tracking for ${shipment.trackingNumber}`,
        category: 'tracking',
        status: 'success',
        details: `${shipment.events.length} events synced.`
      });
      writeDb(db);
      return res.json({ shipment, bootstrap: buildBootstrapPayload(db, role) });
    } catch (err) {
      return sendError(res, err, 400);
    }
  });

  // 14. Gemini AI Product Assistant (Server-side @google/genai, grounded strictly in retrieved fields)
  app.post('/api/dropship/ai/assist', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts) {
      return res.status(403).json({ error: 'Permission denied.' });
    }

    const db = readDb();
    try {
      const result = await runGeminiProductAssistant(req.body);
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: `AI Product Assistant generated grounded merchandising copy (${result.modelUsed})`,
        category: 'ai',
        status: 'success',
        details: `Generated Title: ${result.suggestedTitleEn.slice(0, 80)}`
      });
      writeDb(db);
      return res.json(result);
    } catch (err) {
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: 'AI Product Assistant request failed',
        category: 'ai',
        status: 'error',
        details: err instanceof Error ? err.message : 'Gemini API error'
      });
      writeDb(db);
      return sendError(res, err, 502);
    }
  });

  // ============================================================================
  // 15. STORE COLLECTIONS API (Full CRUD + Validation + Slug Generation + Persistence)
  // ============================================================================
  const normalizeCollectionTitleKey = (value: string): string =>
    value.trim().replace(/\s+/g, ' ').toLowerCase();

  const slugifySegment = (value: string): string => slugifyUnicodeSegment(value);

  const getCanonicalOriginForDb = (db: ReturnType<typeof readDb>): string => {
    const rawHost = normalizeDomainName(
      db.seo_marketing?.technicalSeo?.primarySiteUrl ||
        db.seo_marketing?.primarySiteUrl ||
        db.domain_config?.primaryDomain ||
        'banglaxpress.store'
    ).replace(/^www\./, '');
    return `https://${rawHost || 'banglaxpress.store'}`;
  };

  const applyProductUrlChangeAndRedirect = (
    db: ReturnType<typeof readDb>,
    existingProduct: Product | undefined,
    nextProduct: Product,
    actor: string,
    role: AdminRole,
    reasonPrefix = 'Product URL handle updated'
  ): { product: Product; redirectCreated: boolean; oldPath: string | null; newPath: string } => {
    const origin = getCanonicalOriginForDb(db);
    const now = new Date().toISOString();

    const newCatSlug = slugifyUnicodeSegment(nextProduct.category || 'products') || 'products';
    const rawCandidateSlug = nextProduct.seo?.handle || nextProduct.slug || nextProduct.name || nextProduct.id;
    const newProdSlug = slugifyUnicodeSegment(rawCandidateSlug) || slugifyUnicodeSegment(nextProduct.id);
    const newPath = `/${newCatSlug}/${newProdSlug}`;
    const newFullUrl = `${origin}${newPath}`;

    const prevSlugs = new Set<string>(
      Array.isArray(nextProduct.previousSlugs) ? nextProduct.previousSlugs : []
    );
    const prevPaths = new Set<string>(
      Array.isArray(nextProduct.previousPaths) ? nextProduct.previousPaths : []
    );

    let oldPath: string | null = null;
    let oldSlug: string | null = null;
    let redirectCreated = false;

    if (existingProduct) {
      const oldCatSlug = slugifyUnicodeSegment(existingProduct.category || 'products') || 'products';
      oldSlug =
        slugifyUnicodeSegment(
          existingProduct.seo?.handle || existingProduct.slug || existingProduct.name || existingProduct.id
        ) || null;
      if (oldSlug) {
        oldPath = `/${oldCatSlug}/${oldSlug}`;
      }
    }

    const updatedProduct: Product = {
      ...nextProduct,
      slug: newProdSlug,
      url: newFullUrl,
      seo: {
        ...(nextProduct.seo || {}),
        handle: newProdSlug,
        url: newFullUrl
      }
    };

    if (oldPath && oldPath.toLowerCase() !== newPath.toLowerCase()) {
      if (oldSlug && oldSlug.toLowerCase() !== newProdSlug.toLowerCase()) {
        prevSlugs.add(oldSlug);
      }
      prevPaths.add(oldPath);

      // Remove newPath/newProdSlug from historical lists if reverting back to a previous slug
      prevSlugs.delete(newProdSlug);
      prevPaths.delete(newPath);

      const seoState = db.seo_marketing;
      if (seoState?.technicalSeo) {
        if (!Array.isArray(seoState.technicalSeo.redirects)) {
          seoState.technicalSeo.redirects = [];
        }

        // Remove any inverse or self redirect that would cause a loop upon restoring/updating
        seoState.technicalSeo.redirects = seoState.technicalSeo.redirects.filter(
          (r) =>
            !(
              r.fromPath.toLowerCase() === newPath.toLowerCase() &&
              (r.toPath.toLowerCase() === oldPath!.toLowerCase() || r.toPath.toLowerCase() === newPath.toLowerCase())
            )
        );

        // Create 301 redirect only when the old URL belonged to a published active product
        if (existingProduct?.status === 'active') {
          // Flatten any chained redirects previously pointing to oldPath -> point directly to newPath
          seoState.technicalSeo.redirects = seoState.technicalSeo.redirects.map((r) =>
            r.toPath.toLowerCase() === oldPath!.toLowerCase() &&
            r.fromPath.toLowerCase() !== newPath.toLowerCase()
              ? { ...r, toPath: newPath }
              : r
          );

          const existingRule = seoState.technicalSeo.redirects.find(
            (r) => r.fromPath.toLowerCase() === oldPath!.toLowerCase()
          );
          if (existingRule) {
            existingRule.toPath = newPath;
            existingRule.statusCode = 301;
            existingRule.enabled = true;
          } else {
            seoState.technicalSeo.redirects.unshift({
              id: `redir-prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              fromPath: oldPath,
              toPath: newPath,
              statusCode: 301,
              enabled: true,
              hits: 0,
              createdAt: now,
              createdBy: actor
            });
          }
          redirectCreated = true;

          appendSeoSyncLog(seoState, {
            provider: 'technical_seo',
            action: `${reasonPrefix}: created 301 redirect ${oldPath} → ${newPath}`,
            status: 'success',
            details: `Product "${updatedProduct.name}" (${updatedProduct.id})`,
            actor
          });
        }

        // Sync stored pagesMetadata if a custom SEO override record exists for this product
        if (Array.isArray(seoState.pagesMetadata)) {
          const pageKey = `product:${updatedProduct.id}`;
          seoState.pagesMetadata = seoState.pagesMetadata.map((pm) =>
            pm.pageKey === pageKey || pm.path.toLowerCase() === oldPath!.toLowerCase()
              ? {
                  ...pm,
                  slug: newProdSlug,
                  path: newPath,
                  canonicalUrl: newFullUrl,
                  updatedAt: now,
                  updatedBy: actor
                }
              : pm
          );
        }
      }

      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: `${reasonPrefix}: ${oldPath} → ${newPath}`,
        category: 'publish',
        status: 'success',
        details: `Product ID: ${updatedProduct.id}${redirectCreated ? ' · 301 redirect active' : ''}`
      });
    }

    if (prevSlugs.size > 0) updatedProduct.previousSlugs = Array.from(prevSlugs);
    if (prevPaths.size > 0) updatedProduct.previousPaths = Array.from(prevPaths);

    return { product: updatedProduct, redirectCreated, oldPath, newPath };
  };

  const isCollectionActiveForAssignment = (col: StoreCollectionRecord): boolean =>
    col.published !== false && col.status !== 'archived';

  const syncProductCollectionAssignments = (
    db: ReturnType<typeof readDb>,
    product: Product
  ): Product => {
    const collections = Array.isArray(db.collections) ? db.collections : [];
    const colById = new Map(collections.map((c) => [c.id, c]));
    const colByTitle = new Map(
      collections.map((c) => [normalizeCollectionTitleKey(c.title), c])
    );

    const nextProduct: Product = { ...product };
    let needsReview = Boolean(nextProduct.needsCollectionReview);

    // Preserve technical taxonomy classification before resolving collection display name
    if (!nextProduct.taxonomyCategory && nextProduct.category) {
      const catIsCollection = colByTitle.has(normalizeCollectionTitleKey(nextProduct.category));
      if (!catIsCollection) {
        nextProduct.taxonomyCategory = nextProduct.category;
      }
    }

    // Resolve Primary Collection ID if supplied
    let primaryCol: StoreCollectionRecord | undefined;
    if (typeof nextProduct.collectionId === 'string' && nextProduct.collectionId.trim()) {
      const cid = nextProduct.collectionId.trim();
      primaryCol = colById.get(cid);
      if (primaryCol) {
        nextProduct.collectionId = primaryCol.id;
        nextProduct.category = primaryCol.title;
        if (!isCollectionActiveForAssignment(primaryCol)) {
          needsReview = true;
        } else {
          needsReview = false;
        }
      } else {
        // Referenced collection ID no longer exists — preserve record & flag for admin review
        nextProduct.collectionId = undefined;
        needsReview = true;
      }
    } else if (nextProduct.category) {
      const matchedByTitle = colByTitle.get(normalizeCollectionTitleKey(nextProduct.category));
      if (matchedByTitle) {
        primaryCol = matchedByTitle;
        nextProduct.collectionId = matchedByTitle.id;
        nextProduct.category = matchedByTitle.title;
        needsReview = !isCollectionActiveForAssignment(matchedByTitle);
      }
    }

    // Resolve Multi-Collection IDs & deduplicate
    const resolvedIds = new Set<string>();
    if (Array.isArray(nextProduct.collectionIds)) {
      for (const rawId of nextProduct.collectionIds) {
        const cid = String(rawId || '').trim();
        if (!cid) continue;
        if (colById.has(cid)) {
          resolvedIds.add(cid);
        } else {
          needsReview = true;
        }
      }
    }
    if (primaryCol) {
      resolvedIds.add(primaryCol.id);
    }

    const resolvedTitles = new Set<string>();
    for (const cid of resolvedIds) {
      const col = colById.get(cid);
      if (col) resolvedTitles.add(col.title);
    }
    if (Array.isArray(nextProduct.collections)) {
      for (const rawName of nextProduct.collections) {
        const name = String(rawName || '').trim();
        if (!name) continue;
        const matched = colByTitle.get(normalizeCollectionTitleKey(name));
        if (matched) {
          resolvedIds.add(matched.id);
          resolvedTitles.add(matched.title);
        }
      }
    }

    nextProduct.collectionIds = Array.from(resolvedIds);
    nextProduct.collections = Array.from(resolvedTitles);
    if (needsReview) {
      nextProduct.needsCollectionReview = true;
    } else {
      delete nextProduct.needsCollectionReview;
    }

    // Synchronize manual productIds on collections without overwriting automated rules
    if (nextProduct.id) {
      for (const col of collections) {
        const hasAutomatedRule = Boolean(col.conditionField && col.conditionValue?.trim());
        const isAssigned = resolvedIds.has(col.id);
        const currentIds = Array.isArray(col.productIds) ? [...col.productIds] : [];
        const excludedIds = Array.isArray(col.excludedProductIds) ? [...col.excludedProductIds] : [];

        if (isAssigned) {
          if (excludedIds.includes(nextProduct.id)) {
            col.excludedProductIds = excludedIds.filter((pid) => pid !== nextProduct.id);
          }
          if (!hasAutomatedRule && !currentIds.includes(nextProduct.id)) {
            col.productIds = [...currentIds, nextProduct.id];
          } else if (hasAutomatedRule && !currentIds.includes(nextProduct.id)) {
            // Preserve automated rules while honoring explicit product assignment
            col.productIds = [...currentIds, nextProduct.id];
          }
        } else if (!hasAutomatedRule && currentIds.includes(nextProduct.id)) {
          col.productIds = currentIds.filter((pid) => pid !== nextProduct.id);
        }
        col.productsCount = (col.productIds || []).filter(
          (pid) => !(col.excludedProductIds || []).includes(pid)
        ).length;
      }
    }

    return nextProduct;
  };

  app.get('/api/collections', (req, res) => {
    const db = readDb();
    const version = getDbVersion();
    const activeOnly = String(req.query?.activeOnly || '').toLowerCase() === 'true';
    const etag = `W/"bx-cols-v${version}-${activeOnly ? 'active' : 'all'}"`;
    res.setHeader('ETag', etag);
    res.setHeader('X-BX-Version', String(version));
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.setHeader('Vary', 'Accept-Encoding');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    const list = activeOnly
      ? db.collections
          .filter(isCollectionActiveForAssignment)
          .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
      : db.collections;
    return res.json({ ok: true, success: true, version, collections: list });
  });

  app.post('/api/collections', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to create collections.`,
        code: 'FORBIDDEN'
      });
    }
    const body = req.body || {};
    const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';

    if (!title) {
      return res.status(400).json({
        ok: false,
        error: 'Collection title is required.',
        code: 'VALIDATION_ERROR'
      });
    }

    const db = readDb();
    const titleKey = normalizeCollectionTitleKey(title);
    if (db.collections.some((c) => normalizeCollectionTitleKey(c.title) === titleKey)) {
      return res.status(409).json({
        ok: false,
        error: `A collection named "${title}" already exists.`,
        code: 'DUPLICATE_COLLECTION'
      });
    }

    const existingSlugs = db.collections.map((c) => c.slug).filter(Boolean);
    const slug = body.slug
      ? generateCollectionSlug(String(body.slug), existingSlugs)
      : generateCollectionSlug(title, existingSlugs);

    const id =
      typeof body.id === 'string' && body.id.trim() && !db.collections.some((c) => c.id === body.id.trim())
        ? body.id.trim()
        : `col-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const productIds: string[] = Array.isArray(body.productIds)
      ? Array.from(new Set<string>(body.productIds.map((p: unknown) => String(p)).filter(Boolean)))
      : [];
    const excludedProductIds: string[] = Array.isArray(body.excludedProductIds)
      ? Array.from(new Set<string>(body.excludedProductIds.map((p: unknown) => String(p)).filter(Boolean)))
      : [];

    const nextStatus: 'active' | 'archived' =
      body.status === 'archived' ? 'archived' : 'active';
    const nextPublished =
      nextStatus === 'archived'
        ? false
        : body.published !== undefined
        ? Boolean(body.published)
        : true;

    const now = new Date().toISOString();
    const newCollection: StoreCollectionRecord = {
      id,
      title,
      slug,
      description: typeof body.description === 'string' ? body.description.trim() : '',
      productsCount:
        typeof body.productsCount === 'number' && body.productsCount >= 0
          ? body.productsCount
          : productIds.filter((pid) => !excludedProductIds.includes(pid)).length,
      conditions:
        typeof body.conditions === 'string' && body.conditions.trim()
          ? body.conditions.trim()
          : productIds.length > 0
          ? `Manually managed (${productIds.length} product${productIds.length === 1 ? '' : 's'})`
          : 'No conditions (Manual collection)',
      conditionField: typeof body.conditionField === 'string' ? body.conditionField : undefined,
      conditionOperator: typeof body.conditionOperator === 'string' ? body.conditionOperator : undefined,
      conditionValue: typeof body.conditionValue === 'string' ? body.conditionValue : undefined,
      productIds,
      excludedProductIds,
      image:
        typeof body.image === 'string' && body.image.trim()
          ? extractDataUriImageToMedia(body.image.trim(), id)
          : 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
      badgeLogoText:
        typeof body.badgeLogoText === 'string' && body.badgeLogoText.trim()
          ? body.badgeLogoText.trim()
          : `BANGLA XPRESS ${title.toUpperCase()}`,
      categoryMatch: typeof body.categoryMatch === 'string' ? body.categoryMatch : title,
      themeTemplate: typeof body.themeTemplate === 'string' ? body.themeTemplate : 'Default collection',
      published: nextPublished,
      status: nextStatus,
      channels:
        body.channels && typeof body.channels === 'object'
          ? {
              onlineStore: Boolean(body.channels.onlineStore ?? nextPublished),
              pos: Boolean(body.channels.pos ?? true),
              facebookInstagram: Boolean(body.channels.facebookInstagram ?? true),
              shopApp: Boolean(body.channels.shopApp ?? true)
            }
          : { onlineStore: nextPublished, pos: true, facebookInstagram: true, shopApp: true },
      createdAt: now,
      updatedAt: now
    };

    db.collections.unshift(newCollection);

    // Sync any manually included product IDs onto db.custom_products
    if (Array.isArray(db.custom_products) && productIds.length > 0) {
      const includedSet = new Set(productIds.filter((pid) => !excludedProductIds.includes(pid)));
      db.custom_products = db.custom_products.map((prod) => {
        if (!includedSet.has(prod.id)) return prod;
        const nextColIds = Array.from(new Set([...(prod.collectionIds || []), newCollection.id]));
        const nextColNames = Array.from(new Set([...(prod.collections || []), newCollection.title]));
        return {
          ...prod,
          collectionIds: nextColIds,
          collections: nextColNames
        };
      });
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Created collection "${newCollection.title}" (${newCollection.productsCount} products, slug: /${newCollection.slug})`,
      category: 'import',
      status: 'success',
      details: `Collection ID: ${newCollection.id}`
    });
    syncCollectionMediaToLibrary(db.cms, newCollection, actor);
    invalidateSitemapCache();
    writeDb(db);

    return res.status(201).json({
      ok: true,
      success: true,
      collection: newCollection,
      collections: db.collections
    });
  });

  app.put('/api/collections/:id', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update collections.`,
        code: 'FORBIDDEN'
      });
    }
    const colId = req.params.id;
    const body = req.body || {};

    const db = readDb();
    const idx = db.collections.findIndex((c) => c.id === colId);
    if (idx < 0) {
      return res.status(404).json({
        ok: false,
        error: `Collection "${colId}" not found.`,
        code: 'NOT_FOUND'
      });
    }

    const existing = db.collections[idx];
    const nextTitle =
      typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : existing.title;
    if (!nextTitle) {
      return res.status(400).json({
        ok: false,
        error: 'Collection title cannot be empty.',
        code: 'VALIDATION_ERROR'
      });
    }

    const nextTitleKey = normalizeCollectionTitleKey(nextTitle);
    const duplicate = db.collections.find(
      (c) => c.id !== colId && normalizeCollectionTitleKey(c.title) === nextTitleKey
    );
    if (duplicate) {
      return res.status(409).json({
        ok: false,
        error: `Another collection named "${duplicate.title}" already exists.`,
        code: 'DUPLICATE_COLLECTION'
      });
    }

    const otherSlugs = db.collections
      .filter((c) => c.id !== colId)
      .map((c) => c.slug)
      .filter(Boolean);
    const nextSlug =
      nextTitle.toLowerCase() !== existing.title.toLowerCase() || !existing.slug
        ? generateCollectionSlug(nextTitle, otherSlugs)
        : existing.slug;

    const productIds: string[] = Array.isArray(body.productIds)
      ? Array.from(new Set<string>(body.productIds.map((p: unknown) => String(p)).filter(Boolean)))
      : existing.productIds || [];
    const excludedProductIds: string[] = Array.isArray(body.excludedProductIds)
      ? Array.from(new Set<string>(body.excludedProductIds.map((p: unknown) => String(p)).filter(Boolean)))
      : existing.excludedProductIds || [];

    const nextStatus: 'active' | 'archived' =
      body.status === 'archived'
        ? 'archived'
        : body.status === 'active'
        ? 'active'
        : body.published === true
        ? 'active'
        : existing.status || 'active';

    const nextPublished =
      nextStatus === 'archived'
        ? false
        : body.published !== undefined
        ? Boolean(body.published)
        : existing.published;

    const updated: StoreCollectionRecord = {
      ...existing,
      title: nextTitle,
      slug: nextSlug,
      description:
        typeof body.description === 'string'
          ? body.description.trim()
          : existing.description || '',
      productsCount:
        typeof body.productsCount === 'number' && body.productsCount >= 0
          ? body.productsCount
          : productIds.filter((pid) => !excludedProductIds.includes(pid)).length,
      conditions:
        typeof body.conditions === 'string' && body.conditions.trim()
          ? body.conditions.trim()
          : existing.conditions,
      conditionField:
        body.conditionField === null || body.conditionField === ''
          ? undefined
          : body.conditionField !== undefined
          ? String(body.conditionField)
          : existing.conditionField,
      conditionOperator:
        body.conditionOperator === null || body.conditionOperator === ''
          ? undefined
          : body.conditionOperator !== undefined
          ? String(body.conditionOperator)
          : existing.conditionOperator,
      conditionValue:
        body.conditionValue === null || body.conditionValue === ''
          ? undefined
          : body.conditionValue !== undefined
          ? String(body.conditionValue)
          : existing.conditionValue,
      productIds,
      excludedProductIds,
      image: extractDataUriImageToMedia(
        typeof body.image === 'string' && body.image.trim()
          ? body.image.trim()
          : existing.image,
        colId
      ),
      badgeLogoText:
        typeof body.badgeLogoText === 'string' && body.badgeLogoText.trim()
          ? body.badgeLogoText.trim()
          : `BANGLA XPRESS ${nextTitle.toUpperCase()}`,
      categoryMatch:
        typeof body.categoryMatch === 'string' &&
        normalizeCollectionTitleKey(body.categoryMatch) !== normalizeCollectionTitleKey(existing.title)
          ? body.categoryMatch
          : nextTitle,
      themeTemplate:
        typeof body.themeTemplate === 'string' ? body.themeTemplate : existing.themeTemplate,
      published: nextPublished,
      status: nextStatus,
      channels:
        body.channels && typeof body.channels === 'object'
          ? {
              onlineStore: Boolean(body.channels.onlineStore ?? existing.channels.onlineStore),
              pos: Boolean(body.channels.pos ?? existing.channels.pos),
              facebookInstagram: Boolean(
                body.channels.facebookInstagram ?? existing.channels.facebookInstagram
              ),
              shopApp: Boolean(body.channels.shopApp ?? existing.channels.shopApp)
            }
          : existing.channels,
      updatedAt: new Date().toISOString()
    };

    db.collections[idx] = updated;

    // Automatically propagate collection rename & membership updates across stored products
    const oldTitleKey = normalizeCollectionTitleKey(existing.title);
    const renamed = oldTitleKey !== nextTitleKey;
    const explicitProductIdsProvided = Array.isArray(body.productIds);
    const includedSet = new Set(productIds.filter((pid) => !excludedProductIds.includes(pid)));
    const excludedSet = new Set(excludedProductIds);

    if (Array.isArray(db.custom_products)) {
      db.custom_products = db.custom_products.map((prod) => {
        let changed = false;
        let nextCategory = prod.category;
        let nextCollectionId = prod.collectionId;
        let nextCollectionIds = Array.isArray(prod.collectionIds) ? [...prod.collectionIds] : [];
        let nextCollections = Array.isArray(prod.collections) ? [...prod.collections] : [];
        let nextUrl = prod.url;
        let nextReviewFlag = prod.needsCollectionReview;

        const isPrimaryLinked =
          prod.collectionId === colId ||
          (!prod.collectionId && normalizeCollectionTitleKey(prod.category || '') === oldTitleKey);
        const wasInCollectionsById = nextCollectionIds.includes(colId);
        const wasInCollectionsByName = nextCollections.some(
          (c) => normalizeCollectionTitleKey(c) === oldTitleKey
        );

        if (renamed) {
          if (isPrimaryLinked) {
            nextCollectionId = colId;
            nextCategory = nextTitle;
            const prodSlug = slugifySegment(prod.slug || prod.name || prod.id);
            const catSlug = nextSlug || slugifySegment(nextTitle);
            if (prodSlug && catSlug) {
              const canonicalHost = normalizeDomainName(
                db.domain_config?.primaryDomain || 'banglaxpress.store'
              ).replace(/^www\./, '');
              nextUrl = `https://${canonicalHost}/${catSlug}/${prodSlug}`;
            }
            changed = true;
          }
          if (wasInCollectionsById || wasInCollectionsByName || isPrimaryLinked) {
            nextCollectionIds = Array.from(new Set([...nextCollectionIds, colId]));
            nextCollections = Array.from(
              new Set(
                nextCollections.map((c) =>
                  normalizeCollectionTitleKey(c) === oldTitleKey ? nextTitle : c
                )
              )
            );
            if (!nextCollections.some((c) => normalizeCollectionTitleKey(c) === nextTitleKey)) {
              nextCollections.push(nextTitle);
            }
            changed = true;
          }
        }

        if (explicitProductIdsProvided) {
          if (includedSet.has(prod.id)) {
            if (!nextCollectionIds.includes(colId)) {
              nextCollectionIds.push(colId);
              changed = true;
            }
            if (!nextCollections.some((c) => normalizeCollectionTitleKey(c) === nextTitleKey)) {
              nextCollections.push(nextTitle);
              changed = true;
            }
          } else if (excludedSet.has(prod.id) || (wasInCollectionsById && !updated.conditionField)) {
            const filteredIds = nextCollectionIds.filter((cid) => cid !== colId);
            const filteredNames = nextCollections.filter(
              (c) =>
                normalizeCollectionTitleKey(c) !== nextTitleKey &&
                normalizeCollectionTitleKey(c) !== oldTitleKey
            );
            if (
              filteredIds.length !== nextCollectionIds.length ||
              filteredNames.length !== nextCollections.length
            ) {
              nextCollectionIds = filteredIds;
              nextCollections = filteredNames;
              changed = true;
            }
          }
        }

        if (isPrimaryLinked && !isCollectionActiveForAssignment(updated)) {
          nextReviewFlag = true;
          changed = true;
        } else if (isPrimaryLinked && isCollectionActiveForAssignment(updated) && nextReviewFlag) {
          nextReviewFlag = undefined;
          changed = true;
        }

        if (!changed) return prod;
        let result: Product = {
          ...prod,
          category: nextCategory,
          collectionId: nextCollectionId,
          collectionIds: nextCollectionIds,
          collections: nextCollections,
          url: nextUrl
        };
        if (nextReviewFlag) {
          result.needsCollectionReview = true;
        } else {
          delete result.needsCollectionReview;
        }
        if (renamed && isPrimaryLinked) {
          const urlOutcome = applyProductUrlChangeAndRedirect(
            db,
            prod,
            result,
            actor,
            role,
            `Collection "${updated.title}" renamed`
          );
          result = urlOutcome.product;
        }
        return result;
      });
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated collection "${updated.title}" (${updated.productsCount} products)`,
      category: 'import',
      status: 'success',
      details: `Collection ID: ${updated.id}`
    });
    syncCollectionMediaToLibrary(db.cms, updated, actor);
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      success: true,
      collection: updated,
      collections: db.collections,
      products: Array.isArray(db.custom_products) ? db.custom_products : undefined
    });
  });

  app.delete('/api/collections/:id', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to delete collections.`,
        code: 'FORBIDDEN'
      });
    }
    const colId = req.params.id;
    const db = readDb();
    const target = db.collections.find((c) => c.id === colId);
    if (!target) {
      return res.status(404).json({
        ok: false,
        error: `Collection "${colId}" not found.`,
        code: 'NOT_FOUND'
      });
    }

    const deletedTitleKey = normalizeCollectionTitleKey(target.title);
    db.collections = db.collections.filter((c) => c.id !== colId);

    // Safe deletion: never delete products, images, inventory, or historical orders.
    // Remove deleted collection ID/membership and flag affected products for admin review.
    let affectedCount = 0;
    if (Array.isArray(db.custom_products)) {
      db.custom_products = db.custom_products.map((prod) => {
        const hadPrimary =
          prod.collectionId === colId ||
          (!prod.collectionId && normalizeCollectionTitleKey(prod.category || '') === deletedTitleKey);
        const hadInIds = Array.isArray(prod.collectionIds) && prod.collectionIds.includes(colId);
        const hadInNames =
          Array.isArray(prod.collections) &&
          prod.collections.some((c) => normalizeCollectionTitleKey(c) === deletedTitleKey);

        if (!hadPrimary && !hadInIds && !hadInNames) return prod;
        affectedCount++;

        const nextCollectionIds = (prod.collectionIds || []).filter((cid) => cid !== colId);
        const nextCollections = (prod.collections || []).filter(
          (c) => normalizeCollectionTitleKey(c) !== deletedTitleKey
        );

        const nextProd: Product = {
          ...prod,
          collectionIds: nextCollectionIds,
          collections: nextCollections,
          needsCollectionReview: true
        };
        if (hadPrimary) {
          // Clear broken primary collectionId while keeping category display intact until reassigned
          nextProd.collectionId = undefined;
        }
        return nextProd;
      });
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Deleted collection "${target.title}" (${affectedCount} product${affectedCount === 1 ? '' : 's'} flagged for review)`,
      category: 'import',
      status: 'warning',
      details: `Deleted collection ID: ${colId}`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      success: true,
      deletedId: colId,
      affectedProductsCount: affectedCount,
      collections: db.collections,
      products: Array.isArray(db.custom_products) ? db.custom_products : undefined
    });
  });

  // ============================================================================
  // 16. PURCHASE ORDERS, TRANSFERS, GIFT CARDS & INVENTORY SYNC API
  // ============================================================================
  app.get('/api/admin/purchase-orders', (_req, res) => {
    const db = readDb();
    return res.json({
      ok: true,
      success: true,
      purchaseOrders: db.purchase_orders,
      stockLedger: db.product_stock_ledger
    });
  });

  app.post('/api/admin/purchase-orders', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to create purchase orders.` });
    }
    const body = req.body || {};
    const vendorName = typeof body.vendorName === 'string' ? body.vendorName.trim() : '';
    if (!vendorName) {
      return res.status(400).json({ ok: false, error: 'Supplier / Vendor name is required.' });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ ok: false, error: 'At least one purchase order line item is required.' });
    }
    for (const line of items) {
      if (!Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0) {
        return res.status(400).json({ ok: false, error: 'Item quantity must be greater than 0.' });
      }
      if (!Number.isFinite(Number(line.unitCostBDT)) || Number(line.unitCostBDT) < 0) {
        return res.status(400).json({ ok: false, error: 'Unit cost cannot be negative.' });
      }
    }

    const totalCostBDT = items.reduce(
      (sum: number, i: any) => sum + Number(i.quantity) * Number(i.unitCostBDT),
      0
    );

    const db = readDb();
    const newPO: PurchaseOrderDbRecord = {
      id: body.id || `po-${Date.now()}`,
      poNumber: body.poNumber || `PO-${Math.floor(1000 + Math.random() * 9000)}`,
      vendorName,
      vendorCountry: body.vendorCountry || 'China (Shenzhen)',
      destination: body.destination || 'Dhaka Central Warehouse (Mirpur Hub)',
      status: body.status || 'Ordered',
      orderDate: body.orderDate || new Date().toISOString().split('T')[0],
      expectedDate: body.expectedDate || new Date().toISOString().split('T')[0],
      totalCostBDT,
      items: items.map((i: any) => ({
        productId: String(i.productId || 'item'),
        productName: String(i.productName || 'Product'),
        quantity: Number(i.quantity),
        unitCostBDT: Number(i.unitCostBDT)
      }))
    };

    db.purchase_orders.unshift(newPO);
    writeDb(db);
    return res.status(201).json({
      ok: true,
      success: true,
      purchaseOrder: newPO,
      purchaseOrders: db.purchase_orders
    });
  });

  app.post('/api/admin/purchase-orders/:id/receive', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to receive purchase orders.` });
    }
    const db = readDb();
    const po = db.purchase_orders.find((p) => p.id === req.params.id);
    if (!po) {
      return res.status(404).json({ ok: false, error: 'Purchase order not found.' });
    }
    if (po.status === 'Received') {
      return res.status(409).json({
        ok: false,
        error: `Purchase order ${po.poNumber} has already been received. Duplicate stock receipt prevented.`
      });
    }

    po.status = 'Received';
    po.receivedAt = new Date().toISOString();

    for (const line of po.items) {
      const current = db.product_stock_ledger[line.productId] ?? 0;
      db.product_stock_ledger[line.productId] = current + line.quantity;
    }

    writeDb(db);
    return res.json({
      ok: true,
      success: true,
      purchaseOrder: po,
      purchaseOrders: db.purchase_orders,
      stockLedger: db.product_stock_ledger,
      productStockLedger: db.product_stock_ledger
    });
  });

  app.get('/api/admin/transfers', (_req, res) => {
    const db = readDb();
    return res.json({ ok: true, success: true, transfers: db.stock_transfers });
  });

  app.post('/api/admin/transfers', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to create stock transfers.` });
    }
    const body = req.body || {};
    const origin = String(body.origin || '').trim();
    const destination = String(body.destination || '').trim();
    if (!origin || !destination) {
      return res.status(400).json({ ok: false, error: 'Both origin and destination locations are required.' });
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      return res.status(400).json({
        ok: false,
        error: 'Origin and destination locations cannot be identical.'
      });
    }

    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ ok: false, error: 'At least one item is required for transfer.' });
    }

    const db = readDb();
    for (const line of items) {
      const qty = Number(line.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ ok: false, error: 'Transfer quantity must be a positive integer.' });
      }
      if (body.availableStock !== undefined && qty > Number(body.availableStock)) {
        return res.status(400).json({
          ok: false,
          error: `Insufficient stock for "${line.productName}". Requested ${qty}, available ${body.availableStock}.`
        });
      }
    }

    const newTransfer: StockTransferDbRecord = {
      id: body.id || `tr-${Date.now()}`,
      transferNumber: body.transferNumber || `TR-${Math.floor(500 + Math.random() * 500)}`,
      origin,
      destination,
      status: body.status || 'Pending',
      carrier: body.carrier || 'Steadfast Courier Logistics',
      trackingNumber:
        (typeof body.trackingNumber === 'string' && body.trackingNumber.trim()) ||
        `SF-${Math.floor(100000 + Math.random() * 900000)}`,
      createdDate: body.createdDate || new Date().toISOString().split('T')[0],
      expectedDate: body.expectedDate || new Date().toISOString().split('T')[0],
      items: items.map((i: any) => ({
        productId: String(i.productId || 'item'),
        productName: String(i.productName || 'Product'),
        quantity: Number(i.quantity)
      }))
    };

    db.stock_transfers.unshift(newTransfer);
    writeDb(db);
    return res.status(201).json({
      ok: true,
      success: true,
      transfer: newTransfer,
      transfers: db.stock_transfers
    });
  });

  app.post('/api/admin/transfers/:id/receive', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to receive stock transfers.` });
    }
    const db = readDb();
    const tr = db.stock_transfers.find((t) => t.id === req.params.id);
    if (!tr) {
      return res.status(404).json({ ok: false, error: 'Stock transfer record not found.' });
    }
    if (tr.status === 'Received') {
      return res.status(409).json({
        ok: false,
        error: `Transfer ${tr.transferNumber} has already been marked received.`
      });
    }
    tr.status = 'Received';
    tr.receivedAt = new Date().toISOString();
    writeDb(db);
    return res.json({
      ok: true,
      success: true,
      transfer: tr,
      transfers: db.stock_transfers
    });
  });

  app.get('/api/admin/gift-cards', (_req, res) => {
    const db = readDb();
    return res.json({ ok: true, success: true, giftCards: db.gift_cards });
  });

  app.post('/api/admin/gift-cards', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to issue gift cards.` });
    }
    const body = req.body || {};
    const customerName = String(body.customerName || '').trim();
    if (!customerName) {
      return res.status(400).json({ ok: false, error: 'Customer name is required to issue a gift card.' });
    }
    const initialValueBDT = Number(body.initialValueBDT);
    if (!Number.isFinite(initialValueBDT) || initialValueBDT <= 0) {
      return res.status(400).json({ ok: false, error: 'Gift card value must be greater than 0 BDT.' });
    }

    const db = readDb();
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const code =
      typeof body.code === 'string' && body.code.trim()
        ? body.code.trim().toUpperCase()
        : `BX-GIFT-${randomDigits}-${randomSuffix}`;

    if (db.gift_cards.some((g) => g.code.toUpperCase() === code)) {
      return res.status(409).json({ ok: false, error: `Gift card code "${code}" already exists.` });
    }

    const newCard: GiftCardDbRecord = {
      id: body.id || `gc-${Date.now()}`,
      code,
      customerName,
      customerPhone: String(body.customerPhone || '01700-000000').trim(),
      initialValueBDT,
      currentBalanceBDT: initialValueBDT,
      status: 'Active',
      issuedDate: body.issuedDate || new Date().toISOString().split('T')[0],
      expiryDate: body.expiryDate || 'Never expires',
      notes: body.notes || 'Issued by merchant'
    };

    db.gift_cards.unshift(newCard);
    writeDb(db);
    return res.status(201).json({
      ok: true,
      success: true,
      giftCard: newCard,
      giftCards: db.gift_cards
    });
  });

  app.patch('/api/admin/gift-cards/:id', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to update gift cards.` });
    }
    const db = readDb();
    const card = db.gift_cards.find((g) => g.id === req.params.id);
    if (!card) {
      return res.status(404).json({ ok: false, error: 'Gift card not found.' });
    }
    const { status } = req.body || {};
    if (status && ['Active', 'Partially Used', 'Depleted', 'Disabled'].includes(status)) {
      card.status = status;
    }
    writeDb(db);
    return res.json({
      ok: true,
      success: true,
      giftCard: card,
      giftCards: db.gift_cards
    });
  });

  app.post('/api/admin/gift-cards/:id/redeem', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to redeem gift cards.` });
    }
    const db = readDb();
    const card = db.gift_cards.find((g) => g.id === req.params.id || g.code === req.params.id);
    if (!card) {
      return res.status(404).json({ ok: false, error: 'Gift card not found.' });
    }
    if (card.status === 'Disabled') {
      return res.status(400).json({ ok: false, error: 'Gift card is disabled and cannot be redeemed.' });
    }
    if (card.expiryDate !== 'Never expires' && card.expiryDate < new Date().toISOString().split('T')[0]) {
      return res.status(400).json({ ok: false, error: 'Gift card has expired.' });
    }
    const amount = Number(req.body?.amountBDT);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ ok: false, error: 'Redemption amount must be greater than 0 BDT.' });
    }
    if (amount > card.currentBalanceBDT) {
      return res.status(400).json({
        ok: false,
        error: `Insufficient gift card balance. Available: ৳${card.currentBalanceBDT}, requested: ৳${amount}.`
      });
    }

    card.currentBalanceBDT -= amount;
    card.status = card.currentBalanceBDT === 0 ? 'Depleted' : 'Partially Used';
    writeDb(db);

    return res.json({
      ok: true,
      success: true,
      redeemedAmountBDT: amount,
      giftCard: card,
      giftCards: db.gift_cards
    });
  });

  // Order Stock Deduction & Cancellation Stock Restoration API
  app.post('/api/admin/inventory/order-sync', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canSyncInventory && !permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: `Role "${permissions.label}" is not authorized to sync order stock.` });
    }
    const { orderId, action, items } = req.body as {
      orderId: string;
      action: 'deduct' | 'restore';
      items: Array<{ productId: string; quantity: number; currentStock?: number }>;
    };

    if (!orderId || !action || !Array.isArray(items)) {
      return res.status(400).json({ ok: false, error: 'orderId, action, and items array are required.' });
    }

    const db = readDb();
    if (action === 'deduct') {
      if (db.processed_order_stock_ids.includes(orderId)) {
        return res.json({
          ok: true,
          success: true,
          skipped: true,
          alreadyProcessed: true,
          stockLedger: db.product_stock_ledger,
          productStockLedger: db.product_stock_ledger
        });
      }
      for (const item of items) {
        const base =
          db.product_stock_ledger[item.productId] ??
          (typeof item.currentStock === 'number' ? item.currentStock : 25);
        db.product_stock_ledger[item.productId] = Math.max(0, base - Math.max(0, Number(item.quantity) || 0));
      }
      db.processed_order_stock_ids.push(orderId);
      db.restored_order_stock_ids = db.restored_order_stock_ids.filter((id) => id !== orderId);
    } else if (action === 'restore') {
      if (db.restored_order_stock_ids.includes(orderId)) {
        return res.json({
          ok: true,
          success: true,
          skipped: true,
          alreadyProcessed: true,
          stockLedger: db.product_stock_ledger,
          productStockLedger: db.product_stock_ledger
        });
      }
      for (const item of items) {
        const base =
          db.product_stock_ledger[item.productId] ??
          (typeof item.currentStock === 'number' ? item.currentStock : 0);
        db.product_stock_ledger[item.productId] = base + Math.max(0, Number(item.quantity) || 0);
      }
      db.restored_order_stock_ids.push(orderId);
      db.processed_order_stock_ids = db.processed_order_stock_ids.filter((id) => id !== orderId);
    }

    writeDb(db);
    return res.json({
      ok: true,
      success: true,
      skipped: false,
      alreadyProcessed: false,
      stockLedger: db.product_stock_ledger,
      productStockLedger: db.product_stock_ledger
    });
  });

  const sanitizeProductMedia = (prod: Product): Product => {
    const prefix = `prod-${prod.id || 'item'}`;
    const cleanImg = (u?: string | null) => {
      if (!u || typeof u !== 'string') return '';
      const trimmed = u.trim();
      if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return '';
      return upgradeStorefrontImageUrl(extractDataUriImageToMedia(trimmed, prefix));
    };

    const nextMediaItemsRaw = Array.isArray(prod.mediaItems)
      ? prod.mediaItems
          .map((m) => ({
            ...m,
            url: cleanImg(m?.url)
          }))
          .filter((m) => Boolean(m.url))
      : prod.mediaItems;

    let nextMediaItems: Product['mediaItems'] = nextMediaItemsRaw;
    if (Array.isArray(nextMediaItemsRaw)) {
      const seen = new Set<string>();
      const sorted = [...nextMediaItemsRaw].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      const deduped: typeof sorted = [];
      for (const m of sorted) {
        if (seen.has(m.url)) continue;
        seen.add(m.url);
        deduped.push({
          ...m,
          position: deduped.length,
          isCover: deduped.length === 0
        });
      }
      nextMediaItems = deduped;
    }

    const rawImages = Array.isArray(prod.images)
      ? Array.from(new Set(prod.images.map((u) => cleanImg(u)).filter(Boolean)))
      : [];

    const nextImages = Array.isArray(nextMediaItems)
      ? nextMediaItems.map((m) => m.url)
      : rawImages;

    const validImageSet = new Set(nextImages);
    const nextVariants = Array.isArray(prod.variants)
      ? prod.variants.map((v) => {
          if (!v?.image) return v;
          const cleaned = cleanImg(v.image);
          return {
            ...v,
            image: cleaned && validImageSet.has(cleaned) ? cleaned : nextImages[0]
          };
        })
      : prod.variants;

    let nextSeo = prod.seo;
    if (nextSeo && typeof nextSeo === 'object') {
      const seoCopy = { ...nextSeo } as Record<string, unknown>;
      if (typeof seoCopy.ogImage === 'string' && seoCopy.ogImage.trim()) {
        const cleanedOg = cleanImg(seoCopy.ogImage);
        seoCopy.ogImage = cleanedOg && validImageSet.has(cleanedOg) ? cleanedOg : (nextImages[0] || '');
      }
      if (typeof seoCopy.twitterImage === 'string' && seoCopy.twitterImage.trim()) {
        const cleanedTw = cleanImg(seoCopy.twitterImage);
        seoCopy.twitterImage = cleanedTw && validImageSet.has(cleanedTw) ? cleanedTw : (nextImages[0] || '');
      }
      nextSeo = seoCopy as typeof prod.seo;
    }
    return {
      ...prod,
      images: nextImages,
      mediaItems: nextMediaItems,
      variants: nextVariants,
      seo: nextSeo
    };
  };

  const buildHomepageProductSummary = (prod: Product): Product => ({
    id: prod.id,
    name: prod.name,
    banglaName: prod.banglaName,
    slug: prod.slug,
    url: prod.url,
    category: prod.category,
    subcategory: prod.subcategory,
    price: prod.price,
    originalPrice: prod.originalPrice,
    discountPercent: prod.discountPercent,
    rating: prod.rating,
    reviewCount: prod.reviewCount,
    images: (() => {
      const sourceList =
        Array.isArray(prod.mediaItems) && prod.mediaItems.length > 0
          ? [...prod.mediaItems]
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
              .map((m) => m?.url)
          : Array.isArray(prod.images)
          ? prod.images
          : [];
      const candidates = sourceList
        .filter(
          (u): u is string =>
            typeof u === 'string' && u.trim().length > 0 && !u.trim().startsWith('data:image/svg+xml')
        )
        .map((u) => upgradeStorefrontImageUrl(u));
      return Array.from(new Set(candidates));
    })(),
    inStock: prod.inStock,
    stockCount: prod.stockCount,
    soldCount: prod.soldCount,
    isFlashDeal: prod.isFlashDeal,
    flashDealEnd: prod.flashDealEnd,
    isFeatured: prod.isFeatured,
    isTrending: prod.isTrending,
    badge: prod.badge,
    brand: prod.brand,
    sku: prod.sku,
    shortDescription: prod.shortDescription || '',
    description: '',
    features: [],
    specifications: {},
    warranty: prod.warranty || '',
    colors: prod.colors,
    sizes: prod.sizes,
    options: prod.options,
    bulkPricingTiers: prod.bulkPricingTiers,
    tags: Array.isArray(prod.tags) ? prod.tags.slice(0, 8) : [],
    status: prod.status,
    productType: prod.productType,
    vendor: prod.vendor,
    allowedPaymentMethods: prod.allowedPaymentMethods,
    requireAdvancePayment: prod.requireAdvancePayment,
    advanceAmount: prod.advanceAmount,
    dropshipApprovalStatus: prod.dropshipApprovalStatus,
    collections: prod.collections,
    collectionId: prod.collectionId,
    collectionIds: prod.collectionIds,
    seo: prod.seo?.handle ? { handle: prod.seo.handle } : undefined,
    createdAt: prod.createdAt,
    updatedAt: prod.updatedAt,
    _isSummary: true
  });

  type StorefrontBootstrapCacheEntry = {
    version: number;
    builtAt: number;
    data: {
      ok: true;
      version: number;
      scope: 'homepage' | 'full';
      primaryDomain: string;
      totalProducts: number;
      products: Product[];
      collections: StoreCollectionRecord[];
      cmsPublic: ReturnType<typeof buildCmsPublicPayload>;
      seoPublic: ReturnType<typeof buildPublicSeoPixelConfig>;
      footerConfig: Partial<ThemeConfig['footer']>;
      themeConfig: Partial<ThemeConfig>;
      storePublicConfig: ReturnType<typeof buildPublicStoreConfig>;
      vendorPaymentRules: NonNullable<DropshipDatabaseState['vendor_payment_configs']>['rules'];
      coupons: Coupon[];
    };
  };

  const isPrivateOrReservedIp = (ipRaw: string): boolean => {
    const ip = ipRaw.replace(/^::ffff:/i, '').trim().toLowerCase();
    if (!ip) return true;
    if (net.isIPv4(ip)) {
      const parts = ip.split('.').map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a === 198 && (b === 18 || b === 19)) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(ip)) {
      if (ip === '::' || ip === '::1') return true;
      if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
      if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true;
      if (ip.startsWith('ff')) return true;
      return false;
    }
    return true;
  };

  const validateOutboundExternalUrl = async (
    rawUrl: string
  ): Promise<{ valid: true; url: URL; error?: string } | { valid: false; error: string; url?: URL }> => {
    let parsed: URL;
    try {
      parsed = new URL(String(rawUrl || '').trim());
    } catch {
      return { valid: false, error: 'Invalid endpoint URL format.' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Only HTTP/HTTPS external URLs are allowed.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return { valid: false, error: 'Local or internal hostnames are blocked.' };
    }
    if (net.isIP(host)) {
      if (isPrivateOrReservedIp(host)) {
        return { valid: false, error: 'Private, loopback, or link-local IP addresses are blocked.' };
      }
      return { valid: true, url: parsed };
    }
    try {
      const records = await dns.promises.lookup(host, { all: true });
      if (!records || records.length === 0) {
        return { valid: false, error: 'Endpoint hostname could not be resolved.' };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return { valid: false, error: 'Endpoint resolves to a blocked private or internal IP range.' };
        }
      }
      return { valid: true, url: parsed };
    } catch {
      return { valid: false, error: 'Failed DNS lookup for endpoint hostname.' };
    }
  };

  const resolveUpdatedEncryptedSecret = (incoming: unknown, existingEncrypted?: string): string => {
    if (incoming === undefined) return existingEncrypted || '';
    const str = String(incoming).trim();
    if (!str) return '';
    if (str.includes('••••')) return existingEncrypted || '';
    return encryptSecret(str);
  };

  const buildPublicStoreConfig = (db: DropshipDatabaseState) => {
    const s = db.store_settings;
    const activeGateways = (s?.customGateways || [])
      .filter((g) => g.enabled)
      .map((g) => ({
        id: g.id,
        name: g.name,
        type: g.type,
        accountNumber: g.accountNumber,
        instructions: g.instructions,
        feePercent: g.feePercent,
        logoColor: g.logoColor,
        supportedCurrencies: g.supportedCurrencies
      }));
    return {
      storeName: s?.storeName || 'BanglaXpress',
      storeEmail: s?.storeEmail || 'support@banglaxpress.store',
      storePhone: s?.storePhone || '+8801938812599',
      whatsappNumber: s?.whatsappNumber || '+8801938812599',
      storeAddress: s?.storeAddress || 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh',
      deliveryInsideDhaka: s?.deliveryInsideDhaka ?? 60,
      deliveryDhakaSuburbs: s?.deliveryDhakaSuburbs ?? 100,
      deliveryOutsideDhaka: s?.deliveryOutsideDhaka ?? 120,
      freeShippingThreshold: s?.freeShippingThreshold ?? 3000,
      estimatedDeliveryDhaka: s?.estimatedDeliveryDhaka || '24 - 48 Hours',
      estimatedDeliveryNationwide: s?.estimatedDeliveryNationwide || '48 - 72 Hours',
      codEnabled: s?.codEnabled ?? true,
      codMaxLimit: s?.codMaxLimit ?? 50000,
      bkashEnabled: s?.bkashEnabled ?? true,
      bkashMerchantNo: s?.bkashMerchantNo || '01700-123456',
      nagadEnabled: s?.nagadEnabled ?? true,
      nagadMerchantNo: s?.nagadMerchantNo || '01800-654321',
      sslEnabled: s?.sslEnabled ?? false,
      ziniPayEnabled: getResolvedZiniPayConfig().isConfigured,
      customGateways: activeGateways,
      refundPolicy: s?.refundPolicy || '',
      privacyPolicy: s?.privacyPolicy || '',
      termsPolicy: s?.termsPolicy || '',
      shippingPolicy: s?.shippingPolicy || ''
    };
  };

  const cachedBootstrapByScope: {
    homepage: StorefrontBootstrapCacheEntry | null;
    full: StorefrontBootstrapCacheEntry | null;
  } = {
    homepage: null,
    full: null
  };

  const getStorefrontBootstrapData = (
    db: DropshipDatabaseState,
    scope: 'homepage' | 'full' = 'full'
  ) => {
    const version = getDbVersion();
    const now = Date.now();
    const existing = cachedBootstrapByScope[scope];
    if (existing && existing.version === version && now - existing.builtAt < 30_000) {
      return existing.data;
    }
    const primaryDomain = normalizeDomainName(
      db.domain_config?.primaryDomain || 'banglaxpress.store'
    ).replace(/^www\./, '');
    const allProds = Array.isArray(db.custom_products) ? db.custom_products : [];
    const publicProds = allProds.filter(isPublicProduct);
    const isLean = scope === 'homepage';
    const footerConfig: Partial<ThemeConfig['footer']> =
      db.footer_config && typeof db.footer_config === 'object'
        ? {
            ...db.footer_config,
            socialLinks: Array.isArray(db.footer_config.socialLinks)
              ? db.footer_config.socialLinks
              : buildDefaultFooterSocialLinks(db.cms?.support)
          }
        : {
            socialLinks: buildDefaultFooterSocialLinks(db.cms?.support)
          };
    const data = {
      ok: true as const,
      version,
      scope,
      primaryDomain,
      totalProducts: publicProds.length,
      products: isLean ? publicProds.map(buildHomepageProductSummary) : publicProds,
      collections: Array.isArray(db.collections) ? db.collections : [],
      cmsPublic: buildCmsPublicPayload(db.cms, db.seo_marketing, { leanHomepage: isLean }),
      seoPublic: buildPublicSeoPixelConfig(db, { leanHomepage: isLean }),
      footerConfig,
      themeConfig: (db.theme_config && typeof db.theme_config === 'object' ? db.theme_config : {}) as Partial<ThemeConfig>,
      storePublicConfig: buildPublicStoreConfig(db),
      vendorPaymentRules: db.vendor_payment_configs?.rules || [],
      coupons: Array.isArray(db.custom_coupons) ? db.custom_coupons : VALID_COUPONS
    };
    cachedBootstrapByScope[scope] = { version, builtAt: now, data };
    return data;
  };

  // Lightweight cache-version probe for multi-tab/admin sync checks
  app.get('/api/storefront/version', (_req, res) => {
    readDb();
    const version = getDbVersion();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.json({ ok: true, version });
  });

  // Shared handler for consolidated storefront & homepage bootstrap with ETag + pagination support
  const handleStorefrontBootstrapRequest = (
    req: express.Request,
    res: express.Response,
    defaultScope: 'homepage' | 'full'
  ) => {
    const db = readDb();
    const scope =
      String(req.query?.scope || defaultScope).toLowerCase() === 'homepage' ? 'homepage' : 'full';
    const rawLimit = Number(req.query?.limit);
    const rawOffset = Number(req.query?.offset);
    const hasPagination = Number.isFinite(rawLimit) && rawLimit > 0;
    const limit = hasPagination ? Math.min(Math.max(1, Math.floor(rawLimit)), 200) : 0;
    const offset =
      Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;

    const payload = getStorefrontBootstrapData(db, scope);
    const etag = `W/"bx-v${payload.version}-${scope}-${limit}-${offset}"`;
    res.setHeader('ETag', etag);
    res.setHeader('X-BX-Version', String(payload.version));
    res.setHeader(
      'Cache-Control',
      'public, max-age=0, must-revalidate'
    );
    res.setHeader('Vary', 'Accept-Encoding');

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    if (hasPagination) {
      const sliced = payload.products.slice(offset, offset + limit);
      return res.json({
        ...payload,
        products: sliced,
        productsPartial: offset + sliced.length < payload.totalProducts,
        hasMore: offset + sliced.length < payload.totalProducts
      });
    }
    return res.json(payload);
  };

  // Single unified storefront bootstrap endpoint & dedicated homepage-data endpoint
  app.get('/api/storefront/bootstrap', (req, res) =>
    handleStorefrontBootstrapRequest(req, res, 'full')
  );
  app.get('/api/homepage-data', (req, res) =>
    handleStorefrontBootstrapRequest(req, res, 'homepage')
  );

  // Public & Admin Footer Configuration (Social Media Links + Footer Settings)
  app.get('/api/footer-settings', (_req, res) => {
    const db = readDb();
    const footerConfig: Partial<ThemeConfig['footer']> =
      db.footer_config && typeof db.footer_config === 'object'
        ? {
            ...db.footer_config,
            socialLinks: Array.isArray(db.footer_config.socialLinks)
              ? db.footer_config.socialLinks
              : buildDefaultFooterSocialLinks(db.cms?.support)
          }
        : {
            socialLinks: buildDefaultFooterSocialLinks(db.cms?.support)
          };
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.json({
      ok: true,
      version: getDbVersion(),
      footerConfig
    });
  });

  app.put('/api/admin/footer-settings', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canImportAndEditProducts) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update footer settings.`
      });
    }

    const rawInput =
      req.body && typeof req.body === 'object' && req.body.footerConfig && typeof req.body.footerConfig === 'object'
        ? (req.body.footerConfig as Partial<ThemeConfig['footer']>)
        : (req.body as Partial<ThemeConfig['footer']>);

    if (!rawInput || typeof rawInput !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid footer configuration payload.' });
    }

    const db = readDb();
    const existingFooter =
      db.footer_config && typeof db.footer_config === 'object' ? { ...db.footer_config } : {};

    let validatedSocialLinks = Array.isArray(existingFooter.socialLinks)
      ? existingFooter.socialLinks
      : buildDefaultFooterSocialLinks(db.cms?.support);

    if (rawInput.socialLinks !== undefined) {
      const check = normalizeAndValidateSocialLinks(rawInput.socialLinks);
      if (!check.valid) {
        return res.status(400).json({
          ok: false,
          error: check.errors[0] || 'Invalid social media link configuration.',
          errors: check.errors
        });
      }
      validatedSocialLinks = check.links;
    }

    const sanitizedFooter: Partial<ThemeConfig['footer']> = {
      ...existingFooter,
      socialLinks: validatedSocialLinks
    };

    const stringFields = [
      'aboutText',
      'helpline',
      'whatsapp',
      'email',
      'address',
      'copyrightText',
      'brandName',
      'brandSuffix',
      'logoUrl',
      'categoriesTitle',
      'customerCareTitle',
      'paymentTitle',
      'courierTitle'
    ] as const;
    for (const key of stringFields) {
      if (typeof rawInput[key] === 'string') {
        sanitizedFooter[key] = rawInput[key];
      }
    }
    if (rawInput.logoStyle === 'badge' || rawInput.logoStyle === 'transparent') {
      sanitizedFooter.logoStyle = rawInput.logoStyle;
    }
    if (typeof rawInput.showLogo === 'boolean') {
      sanitizedFooter.showLogo = rawInput.showLogo;
    }
    if (Array.isArray(rawInput.categoriesList)) {
      sanitizedFooter.categoriesList = rawInput.categoriesList;
    }
    if (Array.isArray(rawInput.customerCareItems)) {
      sanitizedFooter.customerCareItems = rawInput.customerCareItems;
    }
    if (Array.isArray(rawInput.paymentMethods)) {
      sanitizedFooter.paymentMethods = rawInput.paymentMethods;
    }
    if (Array.isArray(rawInput.couriersList)) {
      sanitizedFooter.couriersList = rawInput.couriersList;
    }
    if (Array.isArray(rawInput.legalLinks)) {
      sanitizedFooter.legalLinks = rawInput.legalLinks;
    }

    db.footer_config = sanitizedFooter;

    // Keep CMS support social URLs synced for consistency when Facebook/YouTube/Instagram exist
    if (db.cms?.support && Array.isArray(validatedSocialLinks)) {
      const fb = validatedSocialLinks.find((s) => s.icon === 'facebook');
      const yt = validatedSocialLinks.find((s) => s.icon === 'youtube');
      const ig = validatedSocialLinks.find((s) => s.icon === 'instagram');
      if (fb) db.cms.support.facebookUrl = fb.url;
      if (yt) db.cms.support.youtubeUrl = yt.url;
      if (ig) db.cms.support.instagramUrl = ig.url;
      db.cms.support.updatedAt = new Date().toISOString();
    }

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated website footer & social media links configuration',
      category: 'security',
      status: 'success',
      details: `Social links count: ${validatedSocialLinks.length} (enabled: ${
        validatedSocialLinks.filter((s) => s.enabled).length
      })`
    });

    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;

    return res.json({
      ok: true,
      version: getDbVersion(),
      footerConfig: db.footer_config
    });
  });

  // =========================================================================
  // PHASE 3 DB-BACKED STORE SETTINGS, THEME, MARKETS, APPS, BILLING, COURIERS
  // =========================================================================

  // Public sanitized store & theme config
  app.get('/api/store/public-config', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.json({
      ok: true,
      version: getDbVersion(),
      storePublicConfig: buildPublicStoreConfig(db),
      vendorPaymentRules: db.vendor_payment_configs?.rules || [],
      markets: (db.store_markets || []).filter((m) => m.status === 'active')
    });
  });

  app.get('/api/theme-config', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.json({
      ok: true,
      version: getDbVersion(),
      themeConfig: db.theme_config || {},
      footerConfig: db.footer_config || {}
    });
  });

  const normalizeThemeImages = (rawTheme: Partial<ThemeConfig>): Partial<ThemeConfig> => {
    const copy: Partial<ThemeConfig> = { ...rawTheme };
    if (copy.hero && Array.isArray(copy.hero.slides)) {
      copy.hero = {
        ...copy.hero,
        slides: copy.hero.slides.map((s, idx) => ({
          ...s,
          image: s.image ? extractDataUriImageToMedia(s.image, `theme-hero-${idx}`) : s.image
        }))
      };
    }
    if (copy.categoriesSection && Array.isArray(copy.categoriesSection.items)) {
      copy.categoriesSection = {
        ...copy.categoriesSection,
        items: copy.categoriesSection.items.map((cat, idx) => ({
          ...cat,
          image: cat.image ? extractDataUriImageToMedia(cat.image, `theme-cat-${idx}`) : cat.image
        }))
      };
    }
    if (copy.promoBanner?.image) {
      copy.promoBanner = {
        ...copy.promoBanner,
        image: extractDataUriImageToMedia(copy.promoBanner.image, 'theme-promo')
      };
    }
    if (copy.header?.logoUrl) {
      copy.header = {
        ...copy.header,
        logoUrl: extractDataUriImageToMedia(copy.header.logoUrl, 'theme-logo')
      };
    }
    if (copy.footer?.logoUrl) {
      copy.footer = {
        ...copy.footer,
        logoUrl: extractDataUriImageToMedia(copy.footer.logoUrl, 'theme-footer-logo')
      };
    }
    return copy;
  };

  app.get('/api/admin/theme-config', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canImportAndEditProducts) {
      return res.status(403).json({ ok: false, error: 'Unauthorized' });
    }
    const db = readDb();
    return res.json({ ok: true, version: getDbVersion(), themeConfig: db.theme_config || {} });
  });

  app.put('/api/admin/theme-config', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canImportAndEditProducts) {
      return res.status(403).json({ ok: false, error: 'Unauthorized to update theme.' });
    }
    const raw = (req.body?.themeConfig || req.body) as Partial<ThemeConfig>;
    if (!raw || typeof raw !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid theme configuration payload.' });
    }
    const db = readDb();
    const normalized = normalizeThemeImages(raw);
    db.theme_config = normalized;
    if (normalized.footer) {
      db.footer_config = {
        ...(db.footer_config || {}),
        ...normalized.footer
      };
    }
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated storefront theme configuration',
      category: 'security',
      status: 'success',
      details: `Saved theme preset & sections (${normalized.sectionsOrder?.length || 0} sections)`
    });
    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    return res.json({ ok: true, version: getDbVersion(), themeConfig: db.theme_config });
  });

  app.post('/api/admin/theme-config/reset', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized to reset theme.' });
    }
    const db = readDb();
    db.theme_config = {};
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Reset storefront theme configuration to defaults',
      category: 'security',
      status: 'success',
      details: 'Cleared custom overrides in theme_config'
    });
    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    return res.json({ ok: true, version: getDbVersion(), themeConfig: {} });
  });

  // --- Admin Store Settings ---
  const formatAdminStoreSettingsResponse = (db: DropshipDatabaseState) => {
    const s = db.store_settings!;
    return {
      storeName: s.storeName,
      storeLegalName: s.storeLegalName,
      storeEmail: s.storeEmail,
      storePhone: s.storePhone,
      whatsappNumber: s.whatsappNumber,
      storeAddress: s.storeAddress,
      storeDomain: s.storeDomain,
      timezone: s.timezone,
      currency: s.currency,
      orderPrefix: s.orderPrefix,
      planName: s.planName,
      planPrice: s.planPrice,
      autoFulfill: s.autoFulfill,
      lowStockThreshold: s.lowStockThreshold,
      taxIncludedInPrice: s.taxIncludedInPrice,
      taxVatRate: s.taxVatRate,
      taxBinNumber: s.taxBinNumber,
      deliveryInsideDhaka: s.deliveryInsideDhaka,
      deliveryDhakaSuburbs: s.deliveryDhakaSuburbs ?? 100,
      deliveryOutsideDhaka: s.deliveryOutsideDhaka,
      freeShippingThreshold: s.freeShippingThreshold,
      estimatedDeliveryDhaka: s.estimatedDeliveryDhaka,
      estimatedDeliveryNationwide: s.estimatedDeliveryNationwide,
      codEnabled: s.codEnabled,
      codMaxLimit: s.codMaxLimit,
      checkoutRequiresEmail: s.checkoutRequiresEmail,
      checkoutRequiresAddress: s.checkoutRequiresAddress,
      abandonedRecoveryHours: s.abandonedRecoveryHours,
      bkashEnabled: s.bkashEnabled,
      bkashMerchantNo: s.bkashMerchantNo,
      bkashAppKey: s.bkashAppKeyEncrypted ? maskSecret(decryptSecret(s.bkashAppKeyEncrypted)) : '',
      hasBkashAppKey: Boolean(s.bkashAppKeyEncrypted),
      bkashSandbox: s.bkashSandbox,
      nagadEnabled: s.nagadEnabled,
      nagadMerchantNo: s.nagadMerchantNo,
      nagadMerchantId: s.nagadMerchantId,
      nagadSandbox: s.nagadSandbox,
      sslEnabled: s.sslEnabled,
      sslStoreId: s.sslStoreId,
      sslSandbox: s.sslSandbox,
      customGateways: (s.customGateways || []).map((g) => ({
        id: g.id,
        name: g.name,
        type: g.type,
        enabled: g.enabled,
        sandboxMode: g.sandboxMode,
        accountNumber: g.accountNumber,
        instructions: g.instructions,
        endpointUrl: g.endpointUrl,
        webhookUrl: g.webhookUrl,
        apiKey: g.encryptedApiKey ? maskSecret(decryptSecret(g.encryptedApiKey)) : '',
        apiSecret: g.encryptedApiSecret ? maskSecret(decryptSecret(g.encryptedApiSecret)) : '',
        hasApiKey: Boolean(g.encryptedApiKey),
        hasApiSecret: Boolean(g.encryptedApiSecret),
        merchantId: g.merchantId,
        feePercent: g.feePercent,
        logoColor: g.logoColor,
        supportedCurrencies: g.supportedCurrencies,
        updatedAt: g.updatedAt
      })),
      smsProvider: s.smsProvider,
      smsSenderId: s.smsSenderId,
      smsApiToken: s.smsApiTokenEncrypted ? maskSecret(decryptSecret(s.smsApiTokenEncrypted)) : '',
      hasSmsApiToken: Boolean(s.smsApiTokenEncrypted),
      storefrontToken: s.storefrontTokenEncrypted
        ? maskSecret(decryptSecret(s.storefrontTokenEncrypted))
        : '',
      hasStorefrontToken: Boolean(s.storefrontTokenEncrypted),
      adminApiKey: s.adminApiKeyEncrypted ? maskSecret(decryptSecret(s.adminApiKeyEncrypted)) : '',
      hasAdminApiKey: Boolean(s.adminApiKeyEncrypted),
      webhookSecret: s.webhookSecretEncrypted
        ? maskSecret(decryptSecret(s.webhookSecretEncrypted))
        : '',
      hasWebhookSecret: Boolean(s.webhookSecretEncrypted),
      emailNotifyNewOrder: s.emailNotifyNewOrder,
      smsNotifyOrderConfirm: s.smsNotifyOrderConfirm,
      smsNotifyShipped: s.smsNotifyShipped,
      senderName: s.senderName,
      senderEmail: s.senderEmail,
      locations: s.locations,
      refundPolicy: s.refundPolicy,
      privacyPolicy: s.privacyPolicy,
      termsPolicy: s.termsPolicy,
      shippingPolicy: s.shippingPolicy,
      updatedAt: s.updatedAt
    };
  };

  app.get('/api/admin/store-settings', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canManageOrders) {
      return res.status(403).json({ ok: false, error: 'Unauthorized to view store settings.' });
    }
    const db = readDb();
    return res.json({
      ok: true,
      settings: formatAdminStoreSettingsResponse(db),
      mediaAssetCount: db.cms?.mediaAssets?.length || 0,
      mediaTotalBytes: (db.cms?.mediaAssets || []).reduce((acc, m) => acc + (Number(m.sizeBytes) || 0), 0)
    });
  });

  app.put('/api/admin/store-settings', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Only Admin/Super Admin can update store settings.' });
    }
    const body = (req.body || {}) as Record<string, any>;
    const db = readDb();
    const prev = db.store_settings!;
    const nowIso = new Date().toISOString();

    const nextGateways = Array.isArray(body.customGateways)
      ? body.customGateways.map((gw: any) => {
          const existingGw = prev.customGateways.find((x) => x.id === gw.id);
          return {
            id: sanitizePlainText(String(gw.id || `gw-${Date.now()}`), 64),
            name: sanitizePlainText(String(gw.name || 'Custom Gateway'), 80),
            type: ['mfs', 'bank', 'card', 'international', 'custom_api'].includes(gw.type)
              ? gw.type
              : 'custom_api',
            enabled: Boolean(gw.enabled),
            sandboxMode: Boolean(gw.sandboxMode),
            accountNumber: sanitizePlainText(String(gw.accountNumber || ''), 80),
            instructions: sanitizePlainText(String(gw.instructions || ''), 500),
            endpointUrl: sanitizePlainText(String(gw.endpointUrl || ''), 300),
            webhookUrl: sanitizePlainText(String(gw.webhookUrl || ''), 300),
            encryptedApiKey: resolveUpdatedEncryptedSecret(gw.apiKey, existingGw?.encryptedApiKey),
            encryptedApiSecret: resolveUpdatedEncryptedSecret(
              gw.apiSecret,
              existingGw?.encryptedApiSecret
            ),
            merchantId: sanitizePlainText(String(gw.merchantId || ''), 80),
            feePercent: Math.max(0, Math.min(30, Number(gw.feePercent) || 0)),
            logoColor: sanitizePlainText(String(gw.logoColor || 'bg-indigo-600'), 40),
            supportedCurrencies: Array.isArray(gw.supportedCurrencies)
              ? gw.supportedCurrencies.map((c: any) => sanitizePlainText(String(c), 12)).filter(Boolean)
              : ['BDT'],
            updatedAt: nowIso
          };
        })
      : prev.customGateways;

    db.store_settings = {
      ...prev,
      storeName: body.storeName !== undefined ? sanitizePlainText(String(body.storeName), 100) : prev.storeName,
      storeLegalName:
        body.storeLegalName !== undefined
          ? sanitizePlainText(String(body.storeLegalName), 140)
          : prev.storeLegalName,
      storeEmail: body.storeEmail !== undefined ? sanitizePlainText(String(body.storeEmail), 120) : prev.storeEmail,
      storePhone: body.storePhone !== undefined ? sanitizePlainText(String(body.storePhone), 40) : prev.storePhone,
      whatsappNumber:
        body.whatsappNumber !== undefined
          ? sanitizePlainText(String(body.whatsappNumber), 40)
          : prev.whatsappNumber,
      storeAddress:
        body.storeAddress !== undefined ? sanitizePlainText(String(body.storeAddress), 240) : prev.storeAddress,
      storeDomain:
        body.storeDomain !== undefined ? sanitizePlainText(String(body.storeDomain), 120) : prev.storeDomain,
      timezone: body.timezone !== undefined ? sanitizePlainText(String(body.timezone), 60) : prev.timezone,
      currency: body.currency !== undefined ? sanitizePlainText(String(body.currency), 30) : prev.currency,
      orderPrefix:
        body.orderPrefix !== undefined ? sanitizePlainText(String(body.orderPrefix), 16) : prev.orderPrefix,
      planName: body.planName !== undefined ? sanitizePlainText(String(body.planName), 80) : prev.planName,
      planPrice: body.planPrice !== undefined ? sanitizePlainText(String(body.planPrice), 60) : prev.planPrice,
      autoFulfill: body.autoFulfill !== undefined ? Boolean(body.autoFulfill) : prev.autoFulfill,
      lowStockThreshold:
        body.lowStockThreshold !== undefined
          ? Math.max(0, Math.floor(Number(body.lowStockThreshold) || 0))
          : prev.lowStockThreshold,
      taxIncludedInPrice:
        body.taxIncludedInPrice !== undefined ? Boolean(body.taxIncludedInPrice) : prev.taxIncludedInPrice,
      taxVatRate:
        body.taxVatRate !== undefined ? Math.max(0, Math.min(50, Number(body.taxVatRate) || 0)) : prev.taxVatRate,
      taxBinNumber:
        body.taxBinNumber !== undefined ? sanitizePlainText(String(body.taxBinNumber), 60) : prev.taxBinNumber,
      deliveryInsideDhaka:
        body.deliveryInsideDhaka !== undefined
          ? Math.max(0, Number(body.deliveryInsideDhaka) || 0)
          : prev.deliveryInsideDhaka,
      deliveryDhakaSuburbs:
        body.deliveryDhakaSuburbs !== undefined
          ? Math.max(0, Number(body.deliveryDhakaSuburbs) || 0)
          : prev.deliveryDhakaSuburbs ?? 100,
      deliveryOutsideDhaka:
        body.deliveryOutsideDhaka !== undefined
          ? Math.max(0, Number(body.deliveryOutsideDhaka) || 0)
          : prev.deliveryOutsideDhaka,
      freeShippingThreshold:
        body.freeShippingThreshold !== undefined
          ? Math.max(0, Number(body.freeShippingThreshold) || 0)
          : prev.freeShippingThreshold,
      estimatedDeliveryDhaka:
        body.estimatedDeliveryDhaka !== undefined
          ? sanitizePlainText(String(body.estimatedDeliveryDhaka), 60)
          : prev.estimatedDeliveryDhaka,
      estimatedDeliveryNationwide:
        body.estimatedDeliveryNationwide !== undefined
          ? sanitizePlainText(String(body.estimatedDeliveryNationwide), 60)
          : prev.estimatedDeliveryNationwide,
      codEnabled: body.codEnabled !== undefined ? Boolean(body.codEnabled) : prev.codEnabled,
      codMaxLimit:
        body.codMaxLimit !== undefined ? Math.max(0, Number(body.codMaxLimit) || 0) : prev.codMaxLimit,
      checkoutRequiresEmail:
        body.checkoutRequiresEmail !== undefined
          ? Boolean(body.checkoutRequiresEmail)
          : prev.checkoutRequiresEmail,
      checkoutRequiresAddress:
        body.checkoutRequiresAddress !== undefined
          ? Boolean(body.checkoutRequiresAddress)
          : prev.checkoutRequiresAddress,
      abandonedRecoveryHours:
        body.abandonedRecoveryHours !== undefined
          ? Math.max(1, Number(body.abandonedRecoveryHours) || 4)
          : prev.abandonedRecoveryHours,
      bkashEnabled: body.bkashEnabled !== undefined ? Boolean(body.bkashEnabled) : prev.bkashEnabled,
      bkashMerchantNo:
        body.bkashMerchantNo !== undefined
          ? sanitizePlainText(String(body.bkashMerchantNo), 60)
          : prev.bkashMerchantNo,
      bkashAppKeyEncrypted: resolveUpdatedEncryptedSecret(body.bkashAppKey, prev.bkashAppKeyEncrypted),
      bkashSandbox: body.bkashSandbox !== undefined ? Boolean(body.bkashSandbox) : prev.bkashSandbox,
      nagadEnabled: body.nagadEnabled !== undefined ? Boolean(body.nagadEnabled) : prev.nagadEnabled,
      nagadMerchantNo:
        body.nagadMerchantNo !== undefined
          ? sanitizePlainText(String(body.nagadMerchantNo), 60)
          : prev.nagadMerchantNo,
      nagadMerchantId:
        body.nagadMerchantId !== undefined
          ? sanitizePlainText(String(body.nagadMerchantId), 80)
          : prev.nagadMerchantId,
      nagadSandbox: body.nagadSandbox !== undefined ? Boolean(body.nagadSandbox) : prev.nagadSandbox,
      sslEnabled: body.sslEnabled !== undefined ? Boolean(body.sslEnabled) : prev.sslEnabled,
      sslStoreId:
        body.sslStoreId !== undefined ? sanitizePlainText(String(body.sslStoreId), 80) : prev.sslStoreId,
      sslSandbox: body.sslSandbox !== undefined ? Boolean(body.sslSandbox) : prev.sslSandbox,
      customGateways: nextGateways,
      smsProvider:
        body.smsProvider !== undefined ? sanitizePlainText(String(body.smsProvider), 80) : prev.smsProvider,
      smsSenderId:
        body.smsSenderId !== undefined ? sanitizePlainText(String(body.smsSenderId), 60) : prev.smsSenderId,
      smsApiTokenEncrypted: resolveUpdatedEncryptedSecret(body.smsApiToken, prev.smsApiTokenEncrypted),
      storefrontTokenEncrypted: resolveUpdatedEncryptedSecret(
        body.storefrontToken,
        prev.storefrontTokenEncrypted
      ),
      adminApiKeyEncrypted: resolveUpdatedEncryptedSecret(body.adminApiKey, prev.adminApiKeyEncrypted),
      webhookSecretEncrypted: resolveUpdatedEncryptedSecret(
        body.webhookSecret,
        prev.webhookSecretEncrypted
      ),
      emailNotifyNewOrder:
        body.emailNotifyNewOrder !== undefined
          ? Boolean(body.emailNotifyNewOrder)
          : prev.emailNotifyNewOrder,
      smsNotifyOrderConfirm:
        body.smsNotifyOrderConfirm !== undefined
          ? Boolean(body.smsNotifyOrderConfirm)
          : prev.smsNotifyOrderConfirm,
      smsNotifyShipped:
        body.smsNotifyShipped !== undefined ? Boolean(body.smsNotifyShipped) : prev.smsNotifyShipped,
      senderName: body.senderName !== undefined ? sanitizePlainText(String(body.senderName), 80) : prev.senderName,
      senderEmail:
        body.senderEmail !== undefined ? sanitizePlainText(String(body.senderEmail), 120) : prev.senderEmail,
      locations: Array.isArray(body.locations) ? body.locations : prev.locations,
      refundPolicy: body.refundPolicy !== undefined ? sanitizePlainText(String(body.refundPolicy), 4000) : prev.refundPolicy,
      privacyPolicy:
        body.privacyPolicy !== undefined ? sanitizePlainText(String(body.privacyPolicy), 4000) : prev.privacyPolicy,
      termsPolicy: body.termsPolicy !== undefined ? sanitizePlainText(String(body.termsPolicy), 4000) : prev.termsPolicy,
      shippingPolicy:
        body.shippingPolicy !== undefined ? sanitizePlainText(String(body.shippingPolicy), 4000) : prev.shippingPolicy,
      updatedAt: nowIso
    };

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated Store Settings & Payment/Delivery Config',
      category: 'security',
      status: 'success',
      details: `Dhaka ৳${db.store_settings.deliveryInsideDhaka}, Outside ৳${db.store_settings.deliveryOutsideDhaka}, Free >= ৳${db.store_settings.freeShippingThreshold}, Custom Gateways: ${db.store_settings.customGateways.length}`
    });
    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    return res.json({
      ok: true,
      version: getDbVersion(),
      settings: formatAdminStoreSettingsResponse(db)
    });
  });

  app.post('/api/admin/store-settings/test-endpoint', async (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const rawUrl = String(req.body?.endpointUrl || '').trim();
    const check = await validateOutboundExternalUrl(rawUrl);
    if (!check.valid) {
      return res.status(400).json({ ok: false, error: check.error });
    }
    const started = Date.now();
    try {
      const resp = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(7000)
      });
      return res.json({
        ok: true,
        reachable: true,
        status: resp.status,
        latencyMs: Date.now() - started,
        message: `Endpoint reachable (HTTP ${resp.status} in ${Date.now() - started}ms).`
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        reachable: false,
        error: err?.message || 'Unable to connect to external endpoint.'
      });
    }
  });

  // --- Admin Vendor Payment Rules ---
  app.get('/api/admin/vendor-payments', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canManageOrders) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    return res.json({
      ok: true,
      rules: db.vendor_payment_configs?.rules || [],
      customVendors: db.vendor_payment_configs?.customVendors || [],
      updatedAt: db.vendor_payment_configs?.updatedAt || new Date().toISOString()
    });
  });

  app.put('/api/admin/vendor-payments', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const rulesRaw = Array.isArray(req.body?.rules) ? req.body.rules : null;
    const customVendorsRaw = Array.isArray(req.body?.customVendors) ? req.body.customVendors : null;
    const db = readDb();
    const prev = db.vendor_payment_configs!;
    const nowIso = new Date().toISOString();

    const nextRules = rulesRaw
      ? rulesRaw.map((r: any) => ({
          vendorName: sanitizePlainText(String(r.vendorName || ''), 80),
          bkashEnabled: Boolean(r.bkashEnabled),
          nagadEnabled: Boolean(r.nagadEnabled),
          codEnabled: Boolean(r.codEnabled),
          customBkashNumber: r.customBkashNumber
            ? sanitizePlainText(String(r.customBkashNumber), 30)
            : undefined,
          customNagadNumber: r.customNagadNumber
            ? sanitizePlainText(String(r.customNagadNumber), 30)
            : undefined,
          paymentNote: r.paymentNote ? sanitizePlainText(String(r.paymentNote), 200) : undefined,
          updatedAt: r.updatedAt || nowIso
        })).filter((r: any) => r.vendorName)
      : prev.rules;

    const nextCustomVendors: string[] = customVendorsRaw
      ? Array.from(
          new Set<string>(
            customVendorsRaw
              .map((v: any) => sanitizePlainText(String(v || ''), 80).trim())
              .filter(Boolean)
          )
        )
      : prev.customVendors;

    db.vendor_payment_configs = {
      rules: nextRules,
      customVendors: nextCustomVendors,
      updatedAt: nowIso
    };
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated vendor payment rules',
      category: 'security',
      status: 'success',
      details: `${nextRules.length} vendor rule(s) persisted`
    });
    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    return res.json({
      ok: true,
      rules: db.vendor_payment_configs.rules,
      customVendors: db.vendor_payment_configs.customVendors
    });
  });

  app.post('/api/admin/vendor-payments/reset', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    const nowIso = new Date().toISOString();
    db.vendor_payment_configs = {
      rules: [
        { vendorName: 'Merrono', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: nowIso },
        { vendorName: 'Apple', bkashEnabled: true, nagadEnabled: false, codEnabled: true, updatedAt: nowIso },
        { vendorName: 'Samsung', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: nowIso },
        { vendorName: 'Xiaomi', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: nowIso },
        { vendorName: 'Anker', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: nowIso },
        { vendorName: 'Baseus', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: nowIso }
      ],
      customVendors: [],
      updatedAt: nowIso
    };
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Reset vendor payment rules to defaults',
      category: 'security',
      status: 'success',
      details: 'Restored default vendor payment matrix'
    });
    writeDb(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    return res.json({
      ok: true,
      rules: db.vendor_payment_configs.rules,
      customVendors: db.vendor_payment_configs.customVendors
    });
  });

  // --- Admin Markets CRUD ---
  app.get('/api/admin/markets', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canImportAndEditProducts) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    return res.json({ ok: true, markets: db.store_markets || [] });
  });

  app.post('/api/admin/markets', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const b = req.body || {};
    const name = sanitizePlainText(String(b.name || ''), 100).trim();
    const currency = sanitizePlainText(String(b.currency || ''), 30).trim();
    if (!name || !currency) {
      return res.status(400).json({ ok: false, error: 'Market name and currency are required.' });
    }
    const db = readDb();
    const markets = Array.isArray(db.store_markets) ? db.store_markets : [];
    const created = {
      id: `mkt-${Date.now()}`,
      name,
      flag: sanitizePlainText(String(b.flag || '🏳️'), 16) || '🏳️',
      currency,
      rate: sanitizePlainText(String(b.rate || '1.00'), 40) || '1.00',
      languages: Array.isArray(b.languages) && b.languages.length > 0
        ? b.languages.map((l: any) => sanitizePlainText(String(l), 40)).filter(Boolean)
        : ['English'],
      shippingZone: sanitizePlainText(String(b.shippingZone || 'Worldwide'), 120) || 'Worldwide',
      status: (b.status === 'inactive' ? 'inactive' : 'active') as 'active' | 'inactive',
      primary: false,
      domain: sanitizePlainText(String(b.domain || 'banglaxpress.store'), 120),
      taxRate: Math.max(0, Math.min(50, Number(b.taxRate) || 0)),
      updatedAt: new Date().toISOString()
    };
    db.store_markets = [...markets, created];
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Created market ${created.name}`,
      category: 'security',
      status: 'success',
      details: `${created.currency}, shipping: ${created.shippingZone}`
    });
    writeDb(db);
    return res.status(201).json({ ok: true, market: created, markets: db.store_markets });
  });

  app.put('/api/admin/markets/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const markets = Array.isArray(db.store_markets) ? db.store_markets : [];
    const idx = markets.findIndex((m) => m.id === id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Market not found.' });
    }
    const b = req.body || {};
    const existing = markets[idx];
    const nextPrimary = b.primary !== undefined ? Boolean(b.primary) : existing.primary;
    const updated = {
      ...existing,
      name: b.name !== undefined ? sanitizePlainText(String(b.name), 100) : existing.name,
      flag: b.flag !== undefined ? sanitizePlainText(String(b.flag), 16) : existing.flag,
      currency: b.currency !== undefined ? sanitizePlainText(String(b.currency), 30) : existing.currency,
      rate: b.rate !== undefined ? sanitizePlainText(String(b.rate), 40) : existing.rate,
      languages: Array.isArray(b.languages)
        ? b.languages.map((l: any) => sanitizePlainText(String(l), 40)).filter(Boolean)
        : existing.languages,
      shippingZone:
        b.shippingZone !== undefined
          ? sanitizePlainText(String(b.shippingZone), 120)
          : existing.shippingZone,
      status: (b.status === 'active' || b.status === 'inactive'
        ? b.status
        : existing.status) as 'active' | 'inactive',
      primary: nextPrimary,
      domain: b.domain !== undefined ? sanitizePlainText(String(b.domain), 120) : existing.domain,
      taxRate: b.taxRate !== undefined ? Math.max(0, Math.min(50, Number(b.taxRate) || 0)) : existing.taxRate,
      updatedAt: new Date().toISOString()
    };
    db.store_markets = markets.map((m, i) =>
      i === idx ? updated : nextPrimary ? { ...m, primary: false } : m
    );
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated market ${updated.name}`,
      category: 'security',
      status: 'success',
      details: `status=${updated.status}, rate=${updated.rate}`
    });
    writeDb(db);
    return res.json({ ok: true, market: updated, markets: db.store_markets });
  });

  app.delete('/api/admin/markets/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const markets = Array.isArray(db.store_markets) ? db.store_markets : [];
    const target = markets.find((m) => m.id === id);
    if (!target) {
      return res.status(404).json({ ok: false, error: 'Market not found.' });
    }
    if (target.primary) {
      return res.status(400).json({ ok: false, error: 'Primary market cannot be deleted.' });
    }
    db.store_markets = markets.filter((m) => m.id !== id);
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Deleted market ${target.name}`,
      category: 'security',
      status: 'success',
      details: `Market ID ${id}`
    });
    writeDb(db);
    return res.json({ ok: true, markets: db.store_markets });
  });

  // --- Admin Installed Apps & Custom Connectors ---
  const formatAdminApps = (db: DropshipDatabaseState) =>
    (db.installed_apps || []).map((appRow) => ({
      ...appRow,
      fields: appRow.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        value:
          f.type === 'password'
            ? f.encryptedValue
              ? maskSecret(decryptSecret(f.encryptedValue))
              : ''
            : f.value,
        hasSecret: f.type === 'password' ? Boolean(f.encryptedValue) : undefined,
        options: f.options,
        placeholder: f.placeholder
      }))
    }));

  app.get('/api/admin/apps', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    return res.json({ ok: true, apps: formatAdminApps(db) });
  });

  app.put('/api/admin/apps', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const incomingApps = Array.isArray(req.body?.apps) ? req.body.apps : null;
    if (!incomingApps) {
      return res.status(400).json({ ok: false, error: 'Invalid apps list.' });
    }
    const db = readDb();
    const prevApps = db.installed_apps || [];
    const nowIso = new Date().toISOString();

    db.installed_apps = incomingApps.map((appRow: any) => {
      const existingApp = prevApps.find((a) => a.id === appRow.id);
      const nextFields = (Array.isArray(appRow.fields) ? appRow.fields : []).map((f: any) => {
        const prevField = existingApp?.fields.find((pf) => pf.key === f.key);
        if (f.type === 'password') {
          const encryptedValue = resolveUpdatedEncryptedSecret(f.value, prevField?.encryptedValue);
          return {
            key: sanitizePlainText(String(f.key || ''), 50),
            label: sanitizePlainText(String(f.label || f.key || ''), 80),
            type: 'password' as const,
            value: '',
            encryptedValue,
            options: f.options,
            placeholder: f.placeholder
          };
        }
        return {
          key: sanitizePlainText(String(f.key || ''), 50),
          label: sanitizePlainText(String(f.label || f.key || ''), 80),
          type: (['text', 'select', 'toggle'].includes(f.type) ? f.type : 'text') as
            | 'text'
            | 'select'
            | 'toggle',
          value: sanitizePlainText(String(f.value ?? ''), 300),
          options: f.options,
          placeholder: f.placeholder
        };
      });
      return {
        id: sanitizePlainText(String(appRow.id || `app-${Date.now()}`), 64),
        name: sanitizePlainText(String(appRow.name || 'Custom App'), 100),
        category: sanitizePlainText(String(appRow.category || 'Custom Integration'), 60),
        description: sanitizePlainText(String(appRow.description || ''), 300),
        developer: sanitizePlainText(String(appRow.developer || 'BanglaXpress Admin'), 80),
        connected: Boolean(appRow.connected),
        installedAt: appRow.connected ? appRow.installedAt || nowIso : appRow.installedAt,
        lastTestedAt: appRow.lastTestedAt || existingApp?.lastTestedAt,
        endpointUrl: appRow.endpointUrl
          ? sanitizePlainText(String(appRow.endpointUrl), 300)
          : existingApp?.endpointUrl || '',
        fields: nextFields
      };
    });

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated App & Connector Configurations',
      category: 'security',
      status: 'success',
      details: `${db.installed_apps.filter((a) => a.connected).length} of ${db.installed_apps.length} apps connected`
    });
    writeDb(db);
    return res.json({ ok: true, apps: formatAdminApps(db) });
  });

  app.post('/api/admin/apps/:id/test', async (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const appRow = (db.installed_apps || []).find((a) => a.id === id);
    if (!appRow) {
      return res.status(404).json({ ok: false, error: 'App not found.' });
    }
    const targetUrl = String(req.body?.endpointUrl || appRow.endpointUrl || '').trim();
    if (!targetUrl) {
      return res.status(400).json({ ok: false, error: 'No endpoint URL configured for this connector.' });
    }
    const urlCheck = await validateOutboundExternalUrl(targetUrl);
    if (!urlCheck.valid) {
      return res.status(400).json({ ok: false, error: urlCheck.error });
    }
    const started = Date.now();
    try {
      const resp = await fetch(urlCheck.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(7000)
      });
      appRow.lastTestedAt = new Date().toISOString();
      writeDb(db);
      return res.json({
        ok: true,
        reachable: true,
        status: resp.status,
        latencyMs: Date.now() - started,
        lastTestedAt: appRow.lastTestedAt,
        message: `${appRow.name} endpoint responded HTTP ${resp.status} (${Date.now() - started}ms).`
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        reachable: false,
        error: err?.message || `Failed connecting to ${appRow.name} endpoint.`
      });
    }
  });

  app.delete('/api/admin/apps/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const apps = db.installed_apps || [];
    const target = apps.find((a) => a.id === id);
    if (!target) {
      return res.status(404).json({ ok: false, error: 'App not found.' });
    }
    if (id.startsWith('app-custom-')) {
      db.installed_apps = apps.filter((a) => a.id !== id);
    } else {
      target.connected = false;
      target.fields = target.fields.map((f) => ({
        ...f,
        value: f.type === 'toggle' ? f.value : '',
        encryptedValue: ''
      }));
    }
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Disconnected/removed app ${target.name}`,
      category: 'security',
      status: 'success',
      details: `App ID ${id}`
    });
    writeDb(db);
    return res.json({ ok: true, apps: formatAdminApps(db) });
  });

  // --- Admin Billing (Masked metadata ONLY — never stores PAN/CVC!) ---
  app.get('/api/admin/billing', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    return res.json({ ok: true, billing: db.billing_config });
  });

  app.put('/api/admin/billing', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const b = req.body || {};
    const db = readDb();
    const prev = db.billing_config!;
    db.billing_config = {
      ...prev,
      planName: b.planName !== undefined ? sanitizePlainText(String(b.planName), 80) : prev.planName,
      billingCycle:
        b.billingCycle !== undefined ? sanitizePlainText(String(b.billingCycle), 60) : prev.billingCycle,
      billingCurrency:
        b.billingCurrency !== undefined
          ? sanitizePlainText(String(b.billingCurrency), 30)
          : prev.billingCurrency,
      billingAddress: b.billingAddress
        ? {
            company: sanitizePlainText(String(b.billingAddress.company || prev.billingAddress.company), 120),
            street: sanitizePlainText(String(b.billingAddress.street || prev.billingAddress.street), 160),
            city: sanitizePlainText(String(b.billingAddress.city || prev.billingAddress.city), 80),
            postalCode: sanitizePlainText(String(b.billingAddress.postalCode || prev.billingAddress.postalCode), 24),
            country: sanitizePlainText(String(b.billingAddress.country || prev.billingAddress.country), 60),
            binNumber: sanitizePlainText(String(b.billingAddress.binNumber ?? prev.billingAddress.binNumber ?? ''), 60)
          }
        : prev.billingAddress,
      updatedAt: new Date().toISOString()
    };
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated Billing Profile & Currency Settings',
      category: 'security',
      status: 'success',
      details: `Currency: ${db.billing_config.billingCurrency}, City: ${db.billing_config.billingAddress.city}`
    });
    writeDb(db);
    return res.json({ ok: true, billing: db.billing_config });
  });

  app.post('/api/admin/billing/payment-methods', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const b = req.body || {};
    // Accept only tokenized/masked digits — never persist raw card number or CVC
    const rawDigits = String(b.last4 || b.cardNumber || '').replace(/\D/g, '');
    if (rawDigits.length < 4) {
      return res.status(400).json({ ok: false, error: 'Please provide a valid card ending in 4 digits.' });
    }
    const last4 = rawDigits.slice(-4);
    const brand =
      sanitizePlainText(String(b.brand || ''), 32) ||
      (rawDigits.startsWith('4') ? 'Visa' : rawDigits.startsWith('5') ? 'Mastercard' : 'Card');
    const expMonth = sanitizePlainText(String(b.expMonth || ''), 2).replace(/\D/g, '').padStart(2, '0');
    const expYear = sanitizePlainText(String(b.expYear || ''), 4).replace(/\D/g, '');
    if (!expMonth || !expYear) {
      return res.status(400).json({ ok: false, error: 'Expiry month and year are required.' });
    }
    const db = readDb();
    const billing = db.billing_config!;
    const makePrimary = Boolean(b.isPrimary) || billing.paymentMethods.length === 0;
    const method = {
      id: `pm-${Date.now()}`,
      brand,
      last4,
      expMonth,
      expYear,
      cardholderName: b.cardholderName ? sanitizePlainText(String(b.cardholderName), 80) : undefined,
      isPrimary: makePrimary,
      addedAt: new Date().toISOString()
    };
    billing.paymentMethods = [
      ...billing.paymentMethods.map((pm) => (makePrimary ? { ...pm, isPrimary: false } : pm)),
      method
    ];
    billing.updatedAt = new Date().toISOString();
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Added billing card ending in ${last4}`,
      category: 'security',
      status: 'success',
      details: `${brand} •••• ${last4} (exp ${expMonth}/${expYear})`
    });
    writeDb(db);
    return res.status(201).json({ ok: true, method, billing });
  });

  app.delete('/api/admin/billing/payment-methods/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const billing = db.billing_config!;
    billing.paymentMethods = billing.paymentMethods.filter((pm) => pm.id !== id);
    if (billing.paymentMethods.length > 0 && !billing.paymentMethods.some((pm) => pm.isPrimary)) {
      billing.paymentMethods[0].isPrimary = true;
    }
    billing.updatedAt = new Date().toISOString();
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Removed billing payment method ${id}`,
      category: 'security',
      status: 'success',
      details: `Remaining payment methods: ${billing.paymentMethods.length}`
    });
    writeDb(db);
    return res.json({ ok: true, billing });
  });

  app.post('/api/admin/billing/bills/:id/pay', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const billing = db.billing_config!;
    const bill = billing.bills.find((b) => b.id === id);
    if (!bill) {
      return res.status(404).json({ ok: false, error: 'Bill not found.' });
    }
    bill.status = 'paid';
    bill.paidAt = new Date().toISOString();
    billing.updatedAt = bill.paidAt;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Marked bill ${bill.billNumber} as paid`,
      category: 'security',
      status: 'success',
      details: `Amount: ৳${bill.amountBDT}`
    });
    writeDb(db);
    return res.json({ ok: true, bill, billing });
  });

  // --- Admin Courier Configs, Document Settings & Real Fraud History Query ---
  const formatAdminCouriers = (db: DropshipDatabaseState) => {
    const primaryDomain = normalizeDomainName(db.domain_config?.primaryDomain || 'banglaxpress.store').replace(/^www\./, '');
    return (db.courier_configs || []).map((c) => {
      const maskedSecrets: Record<string, string> = {};
      const hasSecrets: Record<string, boolean> = {};
      for (const [k, enc] of Object.entries(c.encryptedFields || {})) {
        hasSecrets[k] = Boolean(enc);
        maskedSecrets[k] = enc ? maskSecret(decryptSecret(enc)) : '';
      }
      return {
        id: c.id,
        name: c.name,
        enabled: c.enabled,
        isSandbox: c.isSandbox,
        webhookUrl: `https://${primaryDomain}/api/webhooks/courier/${c.id}`,
        webhookSecret: c.webhookSecretEncrypted
          ? maskSecret(decryptSecret(c.webhookSecretEncrypted))
          : '',
        hasWebhookSecret: Boolean(c.webhookSecretEncrypted),
        fields: c.fields,
        secretFields: maskedSecrets,
        hasSecrets,
        lastTestedAt: c.lastTestedAt,
        lastTestStatus: c.lastTestStatus,
        lastTestMessage: c.lastTestMessage,
        updatedAt: c.updatedAt
      };
    });
  };

  app.get('/api/admin/couriers', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const db = readDb();
    return res.json({
      ok: true,
      couriers: formatAdminCouriers(db),
      documents: db.courier_documents
    });
  });

  app.put('/api/admin/couriers/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Only Admin/Super Admin can edit courier credentials.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const list = db.courier_configs || [];
    const idx = list.findIndex((c) => c.id === id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Courier provider not found.' });
    }
    const existing = list[idx];
    const b = req.body || {};
    const nextEncrypted: Record<string, string> = { ...existing.encryptedFields };
    if (b.secretFields && typeof b.secretFields === 'object') {
      for (const [k, v] of Object.entries(b.secretFields)) {
        if (Object.prototype.hasOwnProperty.call(existing.encryptedFields, k)) {
          nextEncrypted[k] = resolveUpdatedEncryptedSecret(v, existing.encryptedFields[k]);
        }
      }
    }
    const nextFields: Record<string, string> = { ...existing.fields };
    if (b.fields && typeof b.fields === 'object') {
      for (const [k, v] of Object.entries(b.fields)) {
        nextFields[k] = sanitizePlainText(String(v ?? ''), 300);
      }
    }

    list[idx] = {
      ...existing,
      enabled: b.enabled !== undefined ? Boolean(b.enabled) : existing.enabled,
      isSandbox: b.isSandbox !== undefined ? Boolean(b.isSandbox) : existing.isSandbox,
      webhookSecretEncrypted: resolveUpdatedEncryptedSecret(
        b.webhookSecret,
        existing.webhookSecretEncrypted
      ),
      fields: nextFields,
      encryptedFields: nextEncrypted,
      updatedAt: new Date().toISOString()
    };
    db.courier_configs = list;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated courier config for ${existing.name}`,
      category: 'security',
      status: 'success',
      details: `enabled=${list[idx].enabled}, sandbox=${list[idx].isSandbox}`
    });
    writeDb(db);
    return res.json({
      ok: true,
      courier: formatAdminCouriers(db).find((c) => c.id === id),
      couriers: formatAdminCouriers(db)
    });
  });

  app.post('/api/admin/couriers/:id/test', async (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canManageOrders) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const id = String(req.params.id || '').trim();
    const db = readDb();
    const courier = (db.courier_configs || []).find((c) => c.id === id);
    if (!courier) {
      return res.status(404).json({ ok: false, error: 'Courier provider not found.' });
    }
    const targetUrl = String(req.body?.baseUrl || courier.fields.baseUrl || '').trim();
    const check = await validateOutboundExternalUrl(targetUrl);
    if (!check.valid) {
      return res.status(400).json({ ok: false, error: check.error });
    }
    const started = Date.now();
    try {
      const resp = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(7000)
      });
      courier.lastTestedAt = new Date().toISOString();
      courier.lastTestStatus = 'ok';
      courier.lastTestMessage = `Gateway reachable (HTTP ${resp.status} in ${Date.now() - started}ms)`;
      writeDb(db);
      return res.json({
        ok: true,
        status: resp.status,
        latencyMs: Date.now() - started,
        message: courier.lastTestMessage,
        courier: formatAdminCouriers(db).find((c) => c.id === id)
      });
    } catch (err: any) {
      courier.lastTestedAt = new Date().toISOString();
      courier.lastTestStatus = 'error';
      courier.lastTestMessage = err?.message || 'Gateway connection failed';
      writeDb(db);
      return res.status(502).json({
        ok: false,
        error: courier.lastTestMessage
      });
    }
  });

  app.put('/api/admin/couriers/documents', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !permissions.canManageOrders) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const b = req.body || {};
    const db = readDb();
    const prev = db.courier_documents!;
    const nextLabelLogo =
      b.shippingLabel?.logoDataUrl !== undefined
        ? b.shippingLabel.logoDataUrl
          ? extractDataUriImageToMedia(String(b.shippingLabel.logoDataUrl), 'shipping-label-logo')
          : ''
        : prev.shippingLabel.logoDataUrl;
    const nextInvoiceLogo =
      b.invoice?.logoDataUrl !== undefined
        ? b.invoice.logoDataUrl
          ? extractDataUriImageToMedia(String(b.invoice.logoDataUrl), 'invoice-logo')
          : ''
        : prev.invoice.logoDataUrl;

    db.courier_documents = {
      shippingLabel: {
        ...prev.shippingLabel,
        ...(b.shippingLabel || {}),
        logoDataUrl: nextLabelLogo
      },
      invoice: {
        ...prev.invoice,
        ...(b.invoice || {}),
        logoDataUrl: nextInvoiceLogo
      },
      updatedAt: new Date().toISOString()
    };
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated courier shipping label & invoice templates',
      category: 'order',
      status: 'success',
      details: 'Persisted label & invoice templates to DB'
    });
    writeDb(db);
    return res.json({ ok: true, documents: db.courier_documents });
  });

  // Real DB-driven fraud / delivery history lookup for normalized BD phone number
  app.post('/api/admin/couriers/fraud-check', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Unauthorized.' });
    }
    const rawPhone = String(req.body?.phone || '').trim();
    const norm = normalizeBangladeshMobile(rawPhone);
    if (!norm.valid || !norm.local) {
      return res.status(400).json({
        ok: false,
        error: 'Valid 11-digit Bangladesh mobile number (01XXXXXXXXX) is required.'
      });
    }
    const db = readDb();
    const matchingOrders = (db.store_orders || []).filter((ord) => {
      const n = normalizeBangladeshMobile(ord.phone || '');
      return n.valid && n.local === norm.local;
    });

    const deliveredCount = matchingOrders.filter((o) => o.status === 'delivered').length;
    const cancelledCount = matchingOrders.filter((o) => o.status === 'cancelled').length;
    const inProgressCount = matchingOrders.filter(
      (o) => o.status !== 'delivered' && o.status !== 'cancelled'
    ).length;
    const settledCount = deliveredCount + cancelledCount;
    const successRate =
      settledCount > 0
        ? Math.round((deliveredCount / settledCount) * 100)
        : matchingOrders.length > 0
        ? 100
        : 0;

    let riskLevel: 'low' | 'medium' | 'high' | 'critical' | 'no_data' = 'no_data';
    let recommendation =
      'No prior store order history found for this mobile number. Standard order confirmation recommended.';
    if (matchingOrders.length > 0) {
      if (cancelledCount >= 3 && successRate < 45) {
        riskLevel = 'critical';
        recommendation =
          'CRITICAL RISK: Multiple prior cancellations on record. Require advance delivery charge or manual phone confirmation before dispatch.';
      } else if (cancelledCount >= 2 && successRate < 65) {
        riskLevel = 'high';
        recommendation =
          'HIGH RISK: Elevated cancellation rate detected in store order history. Confirm order via phone before shipping.';
      } else if (cancelledCount >= 1 && successRate < 85) {
        riskLevel = 'medium';
        recommendation =
          'MODERATE RISK: At least one prior cancellation on record. Verify delivery address carefully.';
      } else {
        riskLevel = 'low';
        recommendation =
          'TRUSTED CUSTOMER HISTORY: Reliable order completion record in BanglaXpress database.';
      }
    }

    const courierMap = new Map<string, { name: string; total: number; delivered: number; cancelled: number }>();
    for (const ord of matchingOrders) {
      const cName = ord.courierName?.trim() || 'Store Fulfillment';
      const cur = courierMap.get(cName) || { name: cName, total: 0, delivered: 0, cancelled: 0 };
      cur.total += 1;
      if (ord.status === 'delivered') cur.delivered += 1;
      if (ord.status === 'cancelled') cur.cancelled += 1;
      courierMap.set(cName, cur);
    }

    const couriers = (db.courier_configs || []).map((c) => {
      const hasCreds = Object.values(c.encryptedFields || {}).some((enc) => Boolean(enc));
      const matched = courierMap.get(c.name) || { name: c.name, total: 0, delivered: 0, cancelled: 0 };
      const cSettled = matched.delivered + matched.cancelled;
      return {
        courierId: c.id,
        courierName: c.name,
        apiConfigured: Boolean(c.enabled && hasCreds),
        totalParcels: matched.total,
        delivered: matched.delivered,
        cancelled: matched.cancelled,
        successRate: cSettled > 0 ? Math.round((matched.delivered / cSettled) * 100) : 0
      };
    });

    const configuredExternalApis = couriers.filter((c) => c.apiConfigured).map((c) => c.courierName);

    return res.json({
      ok: true,
      report: {
        phone: norm.local,
        checkedAt: new Date().toISOString(),
        dataSource: 'store_order_history',
        configuredExternalApis,
        totalParcels: matchingOrders.length,
        delivered: deliveredCount,
        cancelled: cancelledCount,
        inProgress: inProgressCount,
        successRate,
        riskLevel,
        recommendation,
        couriers,
        recentOrders: matchingOrders.slice(0, 10).map((o) => ({
          id: o.id,
          createdAt: o.createdAt,
          total: o.total,
          status: o.status,
          courierName: o.courierName || 'Store Fulfillment'
        }))
      }
    });
  });

  // Storefront & Admin Product Catalog Persistence (preserves rearranged image order & cover image)
  app.get('/api/products', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.json({
      ok: true,
      products: Array.isArray(db.custom_products) ? db.custom_products : null
    });
  });

  // Validate candidate product handle / slug for format, reserved routes & uniqueness
  app.get('/api/products/check-slug', (req, res) => {
    const rawSlug = String(req.query.slug || '');
    const category = String(req.query.category || 'products');
    const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;

    const formatCheck = validateProductSlugFormat(rawSlug);
    if (!formatCheck.valid) {
      return res.json({
        ok: true,
        valid: false,
        normalizedSlug: formatCheck.normalizedSlug,
        formattedSuggestion: formatCheck.formattedSuggestion,
        error: formatCheck.error
      });
    }

    const db = readDb();
    const collisionCheck = checkProductSlugCollision({
      slug: formatCheck.normalizedSlug,
      category,
      excludeProductId: excludeId,
      products: db.custom_products || [],
      redirects: db.seo_marketing?.technicalSeo?.redirects || [],
      cmsPages: db.cms?.pages || []
    });

    if (!collisionCheck.unique) {
      return res.json({
        ok: true,
        valid: false,
        normalizedSlug: formatCheck.normalizedSlug,
        error: collisionCheck.error
      });
    }

    const origin = getCanonicalOriginForDb(db);
    const catSlug = slugifyUnicodeSegment(category || 'products') || 'products';
    const canonicalUrl = `${origin}/${catSlug}/${formatCheck.normalizedSlug}`;

    return res.json({
      ok: true,
      valid: true,
      normalizedSlug: formatCheck.normalizedSlug,
      canonicalUrl
    });
  });

  // Dedicated endpoint to update ONLY a product's URL handle / slug without discarding unsaved editor fields
  app.patch('/api/products/:id/slug', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update product handles.`
      });
    }

    const rawSlug = String(req.body?.slug || '');
    const formatCheck = validateProductSlugFormat(rawSlug);
    if (!formatCheck.valid) {
      return res.status(400).json({
        ok: false,
        error: formatCheck.error || 'Invalid product URL handle.'
      });
    }

    const db = readDb();
    const list = Array.isArray(db.custom_products) ? [...db.custom_products] : [];
    const idx = list.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Product not found.' });
    }

    const existingProd = list[idx];
    const effectiveCategory =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim()
        : existingProd.category;

    const collisionCheck = checkProductSlugCollision({
      slug: formatCheck.normalizedSlug,
      category: effectiveCategory,
      excludeProductId: existingProd.id,
      products: list,
      redirects: db.seo_marketing?.technicalSeo?.redirects || [],
      cmsPages: db.cms?.pages || []
    });

    if (!collisionCheck.unique) {
      return res.status(409).json({
        ok: false,
        error: collisionCheck.error
      });
    }

    const now = new Date().toISOString();
    const candidateProduct: Product = {
      ...existingProd,
      slug: formatCheck.normalizedSlug,
      seo: {
        ...(existingProd.seo || {}),
        handle: formatCheck.normalizedSlug
      },
      updatedAt: now
    };

    const outcome = applyProductUrlChangeAndRedirect(
      db,
      existingProd,
      candidateProduct,
      actor,
      role,
      'Edited product handle / slug'
    );

    list[idx] = outcome.product;
    db.custom_products = list;
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      product: outcome.product,
      redirectCreated: outcome.redirectCreated,
      oldPath: outcome.oldPath,
      newPath: outcome.newPath
    });
  });

  // Resolve a single storefront product by slug/handle/path for direct-link fast loading
  app.get('/api/products/resolve', (req, res) => {
    try {
      const rawSlug = String(req.query.slug || '').trim().toLowerCase();
      const rawCategory = String(req.query.category || '').trim().toLowerCase();
      let rawPath = String(req.query.path || '').trim().toLowerCase().replace(/\/+$/, '');
      try {
        rawPath = decodeURIComponent(rawPath);
      } catch {
        // keep rawPath
      }
      if (!rawSlug && !rawPath) return res.status(400).json({ ok: false, error: 'slug or path required' });
      const db = readDb();
      const list = Array.isArray(db.custom_products) ? db.custom_products : [];
      const colById = new Map((db.collections || []).map((c) => [c.id, c]));
      const slugify = (v: string) =>
        String(v || '')
          .toLowerCase()
          .trim()
          .replace(/&/g, '-and-')
          .replace(/['"“”‘’`]/g, '')
          .replace(/[^a-z0-9\u0980-\u09FF-]+/g, '-')
          .replace(/--+/g, '-')
          .replace(/^-+|-+$/g, '');
      const found = list.find((prod) => {
        if (!prod || typeof prod !== 'object' || !isPublicProduct(prod)) return false;
        const pSlug = slugify((prod.seo && prod.seo.handle) || prod.slug || prod.name);
        const pCat = slugify(prod.category);
        const linkedColSlug = prod.collectionId ? slugify(colById.get(prod.collectionId)?.slug || colById.get(prod.collectionId)?.title || '') : '';
        if (rawPath) {
          const prodPath = '/' + pCat + '/' + pSlug;
          if (prodPath === rawPath) return true;
          if (linkedColSlug && '/' + linkedColSlug + '/' + pSlug === rawPath) return true;
          if (
            Array.isArray(prod.previousPaths) &&
            prod.previousPaths.some((pp) => String(pp).toLowerCase().replace(/\/+$/, '') === rawPath)
          ) {
            return true;
          }
        }
        if (rawSlug) {
          const catMatch =
            !rawCategory ||
            rawCategory === 'products' ||
            rawCategory === 'product' ||
            rawCategory === 'all' ||
            pCat === rawCategory ||
            linkedColSlug === rawCategory;
          if ((catMatch && pSlug === rawSlug) || pSlug === rawSlug || String(prod.id).toLowerCase() === rawSlug) {
            return true;
          }
          if (Array.isArray(prod.previousSlugs) && prod.previousSlugs.some((ps) => slugify(ps) === rawSlug)) {
            return true;
          }
        }
        return false;
      });
      if (!found) return res.status(404).json({ ok: false, error: 'Product not found' });
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      return res.json({ ok: true, product: found });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to resolve product' });
    }
  });
  app.post('/api/products/sync', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update products.`
      });
    }
    const incoming = req.body?.products;
    if (!Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, error: 'products array is required.' });
    }
    const db = readDb();
    const now = new Date().toISOString();
    const existingById = new Map((db.custom_products || []).map((p) => [p.id, p]));
    const nextProducts: Product[] = [];

    for (const rawProd of incoming as Product[]) {
      const prev = existingById.get(rawProd.id);
      const synced = syncProductCollectionAssignments(db, sanitizeProductMedia(rawProd));

      const candidateSlugRaw =
        synced.seo?.handle || synced.slug || suggestProductSlugFromTitle(synced.name) || synced.id;
      const slugVal = validateProductSlugFormat(candidateSlugRaw);
      const cleanSlug = slugVal.valid
        ? slugVal.normalizedSlug
        : suggestProductSlugFromTitle(synced.name) || slugifyUnicodeSegment(synced.id);

      const collision = checkProductSlugCollision({
        slug: cleanSlug,
        category: synced.category,
        excludeProductId: synced.id,
        products: nextProducts,
        redirects: db.seo_marketing?.technicalSeo?.redirects || [],
        cmsPages: db.cms?.pages || []
      });

      const resolvedSlug = collision.unique
        ? cleanSlug
        : `${cleanSlug}-${slugifyUnicodeSegment(synced.id).slice(-6)}`;

      const stamped: Product = {
        ...synced,
        slug: resolvedSlug,
        seo: {
          ...(synced.seo || {}),
          handle: resolvedSlug
        },
        createdAt: synced.createdAt || prev?.createdAt || now,
        updatedAt: now
      };

      const urlOutcome = applyProductUrlChangeAndRedirect(
        db,
        prev,
        stamped,
        actor,
        role,
        'Synced product handle'
      );
      nextProducts.push(urlOutcome.product);
      syncProductMediaToLibrary(db.cms, urlOutcome.product, actor);
    }

    db.custom_products = nextProducts;
    recalculateAllProductRatings(db);
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    invalidateSitemapCache();
    writeDb(db);
    return res.json({
      ok: true,
      version: getDbVersion(),
      count: db.custom_products.length,
      products: db.custom_products,
      collections: db.collections
    });
  });

  app.put('/api/products/:id', requireAdminAuth, (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update products.`
      });
    }
    const incomingProduct = req.body as Product;
    if (!incomingProduct || !incomingProduct.id) {
      return res.status(400).json({ ok: false, error: 'Valid product payload is required.' });
    }
    const db = readDb();
    const now = new Date().toISOString();
    const list = Array.isArray(db.custom_products) ? [...db.custom_products] : [];
    const idx = list.findIndex((p) => p.id === req.params.id || p.id === incomingProduct.id);
    const existingProd = idx >= 0 ? list[idx] : undefined;

    const syncedCollectionProd = syncProductCollectionAssignments(db, incomingProduct);
    const rawSlugInput = String(
      syncedCollectionProd.seo?.handle ||
        syncedCollectionProd.slug ||
        suggestProductSlugFromTitle(syncedCollectionProd.name || '') ||
        ''
    );
    const formatCheck = validateProductSlugFormat(rawSlugInput);
    if (!formatCheck.valid) {
      return res.status(400).json({
        ok: false,
        error: formatCheck.error || 'Invalid product URL handle.'
      });
    }

    const collisionCheck = checkProductSlugCollision({
      slug: formatCheck.normalizedSlug,
      category: syncedCollectionProd.category,
      excludeProductId: syncedCollectionProd.id,
      products: list,
      redirects: db.seo_marketing?.technicalSeo?.redirects || [],
      cmsPages: db.cms?.pages || []
    });
    if (!collisionCheck.unique) {
      return res.status(409).json({
        ok: false,
        error: collisionCheck.error
      });
    }

    let productToSave: Product = sanitizeProductMedia({
      ...syncedCollectionProd,
      slug: formatCheck.normalizedSlug,
      seo: {
        ...(syncedCollectionProd.seo || {}),
        handle: formatCheck.normalizedSlug
      },
      createdAt: incomingProduct.createdAt || existingProd?.createdAt || now,
      updatedAt: now
    });

    // Ensure images and mediaItems stay 100% synchronized in exact position order (including 0 images = [])
    if (Array.isArray(productToSave.mediaItems)) {
      const sortedMedia = [...productToSave.mediaItems]
        .filter((m) => m && typeof m.url === 'string' && m.url.trim() !== '' && !m.url.trim().startsWith('data:image/svg+xml'))
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        .map((m, pos) => ({ ...m, position: pos, isCover: pos === 0 }));
      productToSave.mediaItems = sortedMedia;
      productToSave.images = sortedMedia.map((m) => m.url);
    }

    const urlOutcome = applyProductUrlChangeAndRedirect(
      db,
      existingProd,
      productToSave,
      actor,
      role,
      'Saved product details'
    );
    productToSave = urlOutcome.product;

    delete (productToSave as Partial<Product>)._isSummary;

    if (idx >= 0) {
      list[idx] = productToSave;
    } else {
      list.unshift(productToSave);
    }
    db.custom_products = list;
    recalculateProductRatingStats(db, productToSave.id);
    const updatedStoredProduct =
      db.custom_products.find((p) => p.id === productToSave.id) || productToSave;
    if (typeof updatedStoredProduct.stockCount === 'number' && Number.isFinite(updatedStoredProduct.stockCount)) {
      db.product_stock_ledger[updatedStoredProduct.id] = Math.max(0, Math.floor(updatedStoredProduct.stockCount));
    }
    syncProductMediaToLibrary(db.cms, updatedStoredProduct, actor);
    if (Array.isArray(db.seo_marketing?.pagesMetadata)) {
      const pageKey = `product:${updatedStoredProduct.id}`;
      const seoIdx = db.seo_marketing.pagesMetadata.findIndex((pm) => pm.pageKey === pageKey);
      if (seoIdx >= 0) {
        const existingMeta = db.seo_marketing.pagesMetadata[seoIdx];
        const nextSeoTitle = updatedStoredProduct.seo?.title?.trim() || existingMeta.seoTitle;
        const nextSeoDesc = updatedStoredProduct.seo?.description?.trim();
        const nextSlug = updatedStoredProduct.seo?.handle || updatedStoredProduct.slug || existingMeta.slug;
        const nextPath = `/${slugifyUnicodeSegment(updatedStoredProduct.category || 'all')}/${nextSlug}`;
        db.seo_marketing.pagesMetadata[seoIdx] = {
          ...existingMeta,
          entityName: updatedStoredProduct.name,
          slug: nextSlug,
          path: nextPath,
          seoTitle: nextSeoTitle,
          metaDescription: nextSeoDesc !== undefined && nextSeoDesc !== '' ? nextSeoDesc : existingMeta.metaDescription,
          ogTitle: updatedStoredProduct.seo?.ogTitle?.trim() || nextSeoTitle,
          ogDescription:
            nextSeoDesc !== undefined && nextSeoDesc !== ''
              ? nextSeoDesc
              : existingMeta.ogDescription,
          canonicalUrl: updatedStoredProduct.seo?.url || existingMeta.canonicalUrl,
          updatedAt: now
        };
      }
    }
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    invalidateSitemapCache();
    writeDb(db);
    return res.json({
      ok: true,
      version: getDbVersion(),
      product: updatedStoredProduct,
      collections: db.collections,
      redirectCreated: urlOutcome.redirectCreated
    });
  });

  app.get('/api/coupons', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      coupons: Array.isArray(db.custom_coupons) ? db.custom_coupons : null
    });
  });

  app.post('/api/coupons/sync', requireAdminAuth, (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManagePricingAndFinance && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to modify coupons.`
      });
    }
    const incoming = req.body?.coupons;
    if (!Array.isArray(incoming)) {
      return res.status(400).json({ ok: false, error: 'coupons array is required.' });
    }
    const db = readDb();
    db.custom_coupons = incoming as Coupon[];
    writeDb(db);
    return res.json({
      ok: true,
      count: db.custom_coupons.length,
      coupons: db.custom_coupons
    });
  });

  app.delete('/api/products/reset', requireAdminAuth, (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to reset product catalog.`
      });
    }
    const db = readDb();
    delete db.custom_products;
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    invalidateSitemapCache();
    writeDb(db);
    return res.json({ ok: true });
  });

  app.delete('/api/products/:id', requireAdminAuth, (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canImportAndEditProducts && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to delete products.`
      });
    }
    const db = readDb();
    if (Array.isArray(db.custom_products)) {
      db.custom_products = db.custom_products.filter((p) => p.id !== req.params.id);
      cachedBootstrapByScope.homepage = null;
      cachedBootstrapByScope.full = null;
      invalidateSitemapCache();
      writeDb(db);
    }
    return res.json({ ok: true });
  });

  // =========================================================================
  // CUSTOM DOMAINS, DNS VERIFICATION & SSL MANAGEMENT API
  // =========================================================================

  // Public non-sensitive domain info for storefront canonical URLs
  app.get('/api/domains/public', (_req, res) => {
    const db = readDb();
    const cfg = db.domain_config;
    const primaryRec = cfg.domains.find((d) => d.id === cfg.primaryDomainId) || cfg.domains[0];
    return res.json({
      ok: true,
      primaryDomain: cfg.primaryDomain,
      enforceHttps: cfg.enforceHttps,
      sslActive: Boolean(primaryRec?.ssl?.httpsEnabled),
      status: primaryRec?.status || 'pending'
    });
  });

  // Admin: Get full Domain & SSL configuration
  app.get('/api/admin/domains', (_req, res) => {
    const db = readDb();
    return res.json({
      ok: true,
      config: db.domain_config
    });
  });

  // Admin: Add New Custom Domain
  app.post('/api/admin/domains', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to add or modify store domains.`
      });
    }

    const rawDomain = String(req.body?.domain || '');
    const domain = normalizeDomainName(rawDomain);
    if (!isValidDomainName(domain)) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter a valid domain name (e.g. banglaxpress.store or shop.example.com) without http:// or paths.'
      });
    }

    const db = readDb();
    const cfg = db.domain_config;
    if (cfg.domains.some((d) => normalizeDomainName(d.domain) === domain)) {
      return res.status(409).json({
        ok: false,
        error: `Domain "${domain}" is already added to this store.`
      });
    }

    const now = new Date().toISOString();
    const token = generateVerificationToken(domain);
    const isMyshopify = domain.endsWith('.myshopify.com');
    const domainRole: StoreDomainRecord['role'] = isMyshopify ? 'shopify_fallback' : 'secondary';
    const newRecord: StoreDomainRecord = {
      id: `dom-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      domain,
      role: domainRole,
      status: 'pending',
      ownershipVerified: false,
      verificationToken: token,
      redirectToPrimary: req.body?.redirectToPrimary !== false,
      redirectType: req.body?.redirectType === 302 ? 302 : 301,
      dnsRecords: buildRequiredDnsRecords(domain, token, cfg.hosting, domainRole),
      ssl: {
        status: 'pending',
        httpsEnabled: false,
        autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported,
        httpToHttpsRedirect: false,
        protocol: null,
        issuer: null,
        subjectCn: null,
        sanDomains: [],
        validFrom: null,
        expiresAt: null,
        daysUntilExpiry: null,
        authorized: false,
        errorMessage: null,
        lastCheckedAt: null,
        provisioningNote: 'Configure DNS records at your registrar, then run Check DNS & Verify.'
      },
      lastDnsCheckedAt: null,
      propagationHint:
        'Add the required DNS records at your domain registrar, then click "Check DNS" to verify.',
      createdAt: now,
      updatedAt: now
    };

    cfg.domains.push(newRecord);
    cfg.updatedAt = now;
    cfg.updatedBy = actor;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Added custom domain "${domain}" (status: pending DNS verification)`,
      category: 'security',
      status: 'success',
      details: `Verification TXT token generated. Ownership must be verified before promoting to primary.`
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      domain: newRecord,
      config: cfg
    });
  });

  // Admin: Live Check DNS Records & Live SSL Inspection for a specific domain
  app.post('/api/admin/domains/:id/check-dns', async (req, res) => {
    const { actor, role } = getRequestActor(req);
    const db = readDb();
    const cfg = db.domain_config;
    const idx = cfg.domains.findIndex((d) => d.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Domain record not found.' });
    }

    const current = cfg.domains[idx];
    try {
      const [dnsCheck, sslCheck] = await Promise.all([
        performLiveDnsCheck(current, cfg.hosting),
        performLiveSslCheck(
          current.domain,
          cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        )
      ]);

      const updated: StoreDomainRecord = {
        ...current,
        dnsRecords: dnsCheck.dnsRecords,
        status: dnsCheck.status,
        ownershipVerified: dnsCheck.ownershipVerified,
        lastDnsCheckedAt: dnsCheck.checkedAt,
        propagationHint: dnsCheck.propagationHint,
        ssl: {
          ...sslCheck,
          autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        },
        updatedAt: dnsCheck.checkedAt
      };

      cfg.domains[idx] = updated;
      cfg.updatedAt = dnsCheck.checkedAt;
      cfg.updatedBy = actor;
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: `Checked live DNS & SSL for "${updated.domain}" (DNS: ${updated.status}, SSL: ${updated.ssl.status})`,
        category: 'security',
        status: updated.status === 'verified' ? 'success' : 'warning',
        details: updated.propagationHint || 'All required DNS records matched.'
      });
      writeDb(db);

      return res.json({
        ok: true,
        domain: updated,
        config: cfg
      });
    } catch (err) {
      return sendError(res, err, 500);
    }
  });

  // Admin: Verify Domain Ownership & DNS Readiness
  app.post('/api/admin/domains/:id/verify', async (req, res) => {
    const { actor, role } = getRequestActor(req);
    const db = readDb();
    const cfg = db.domain_config;
    const idx = cfg.domains.findIndex((d) => d.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Domain record not found.' });
    }

    const current = cfg.domains[idx];
    try {
      const [dnsCheck, sslCheck] = await Promise.all([
        performLiveDnsCheck(current, cfg.hosting),
        performLiveSslCheck(
          current.domain,
          cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        )
      ]);

      const updated: StoreDomainRecord = {
        ...current,
        dnsRecords: dnsCheck.dnsRecords,
        status: dnsCheck.status,
        ownershipVerified: dnsCheck.ownershipVerified,
        lastDnsCheckedAt: dnsCheck.checkedAt,
        propagationHint: dnsCheck.propagationHint,
        ssl: {
          ...sslCheck,
          autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        },
        updatedAt: dnsCheck.checkedAt
      };

      cfg.domains[idx] = updated;
      cfg.updatedAt = dnsCheck.checkedAt;
      cfg.updatedBy = actor;
      writeDb(db);

      const verified = updated.ownershipVerified && updated.status === 'verified';
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: verified
          ? `Verified domain ownership & DNS for "${updated.domain}"`
          : `Domain verification incomplete for "${updated.domain}" (${updated.status})`,
        category: 'security',
        status: verified ? 'success' : 'warning',
        details: updated.propagationHint || 'Domain ownership and routing verified.'
      });
      writeDb(db);

      return res.json({
        ok: true,
        verified,
        ownershipVerified: updated.ownershipVerified,
        domain: updated,
        config: cfg,
        message: verified
          ? `Domain "${updated.domain}" is verified against ${cfg.hosting.configuredProvider}.`
          : updated.ownershipVerified
          ? `Ownership TXT token verified for "${updated.domain}", but routing DNS records (${updated.dnsRecords
              .filter((r) => r.purpose !== 'ownership_verification' && r.status !== 'verified')
              .map((r) => `${r.type} ${r.host}`)
              .join(', ')}) still need attention.`
          : `Verification failed for "${updated.domain}". Update the DNS records or add the TXT verification record at your registrar, then retry after propagation.`
      });
    } catch (err) {
      return sendError(res, err, 500);
    }
  });

  // Admin: Live SSL Certificate Status Check / Provisioning Check
  app.post('/api/admin/domains/:id/check-ssl', async (req, res) => {
    const { actor, role } = getRequestActor(req);
    const requestProvision = Boolean(req.body?.requestProvision);
    const db = readDb();
    const cfg = db.domain_config;
    const idx = cfg.domains.findIndex((d) => d.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Domain record not found.' });
    }

    const current = cfg.domains[idx];
    try {
      const sslInfo = await performLiveSslCheck(
        current.domain,
        cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
      );

      let provisioningNote = sslInfo.provisioningNote || null;
      let provisioningError: string | null = sslInfo.errorMessage || null;
      let finalStatus = sslInfo.status;

      if (requestProvision && sslInfo.status !== 'active') {
        // Re-check DNS first before claiming provisioning can proceed
        const dnsCheck = await performLiveDnsCheck(current, cfg.hosting);
        current.dnsRecords = dnsCheck.dnsRecords;
        current.status = dnsCheck.status;
        current.ownershipVerified = dnsCheck.ownershipVerified;
        current.lastDnsCheckedAt = dnsCheck.checkedAt;
        current.propagationHint = dnsCheck.propagationHint;

        if (dnsCheck.status !== 'verified') {
          finalStatus = 'error';
          provisioningError = `SSL certificate provisioning blocked: DNS records for "${current.domain}" are not verified against ${cfg.hosting.configuredProvider} yet. Fix DNS records first and wait for propagation.`;
        } else if (!cfg.hosting.autoSslSupported) {
          finalStatus = 'error';
          provisioningError = `Automatic SSL provisioning is not available on hosting profile "${cfg.hosting.configuredProvider}". Install/renew a Let's Encrypt or CA certificate directly on your origin server or Cloudflare proxy.`;
        } else {
          finalStatus = 'provisioning';
          provisioningNote = `DNS is verified. Managed TLS certificate issuance for "${current.domain}" requires mapping the domain in your ${cfg.hosting.detectedProviderLabel} console (Google-managed certificates typically activate within 15 minutes after mapping).`;
          provisioningError = null;
        }
      }

      const updated: StoreDomainRecord = {
        ...current,
        ssl: {
          ...sslInfo,
          status: finalStatus,
          errorMessage: provisioningError,
          provisioningNote,
          autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        },
        updatedAt: new Date().toISOString()
      };

      cfg.domains[idx] = updated;
      cfg.updatedAt = updated.updatedAt;
      cfg.updatedBy = actor;
      appendAuditLog(db, {
        actor,
        actorRole: role,
        action: `Checked SSL certificate for "${updated.domain}" (status: ${updated.ssl.status})`,
        category: 'security',
        status: updated.ssl.status === 'active' ? 'success' : 'warning',
        details: updated.ssl.errorMessage || updated.ssl.provisioningNote || ''
      });
      writeDb(db);

      return res.json({
        ok: true,
        domain: updated,
        config: cfg
      });
    } catch (err) {
      return sendError(res, err, 500);
    }
  });

  // Admin: Promote Verified Domain to Primary Domain (validates ownership before activation)
  app.post('/api/admin/domains/:id/set-primary', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to change the primary store domain.`
      });
    }

    const db = readDb();
    const cfg = db.domain_config;
    const targetIdx = cfg.domains.findIndex((d) => d.id === req.params.id);
    if (targetIdx < 0) {
      return res.status(404).json({ ok: false, error: 'Target domain not found.' });
    }

    const target = cfg.domains[targetIdx];
    if (target.role === 'primary') {
      return res.json({
        ok: true,
        message: `"${target.domain}" is already the primary domain.`,
        config: cfg
      });
    }

    // Run fresh live DNS verification before allowing primary activation
    const dnsCheck = await performLiveDnsCheck(target, cfg.hosting);
    const sslCheck = await performLiveSslCheck(
      target.domain,
      cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
    );

    const now = dnsCheck.checkedAt;
    cfg.domains[targetIdx] = {
      ...target,
      dnsRecords: dnsCheck.dnsRecords,
      status: dnsCheck.status,
      ownershipVerified: dnsCheck.ownershipVerified,
      lastDnsCheckedAt: now,
      propagationHint: dnsCheck.propagationHint,
      ssl: {
        ...sslCheck,
        autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
      },
      updatedAt: now
    };

    // Strict ownership & DNS verification gate (no faked verification!)
    if (!dnsCheck.ownershipVerified) {
      writeDb(db);
      return res.status(422).json({
        ok: false,
        code: 'OWNERSHIP_NOT_VERIFIED',
        error: `Cannot set "${target.domain}" as Primary Domain until domain ownership is verified. Add the TXT record (_banglaxpress-verify → ${target.verificationToken}) or point the required A & CNAME records to your active host, then run Verify Domain.`,
        domain: cfg.domains[targetIdx],
        config: cfg
      });
    }

    // Promote target to primary; demote previous primary to secondary with redirect enabled (loop-free)
    cfg.domains = cfg.domains.map((d) => {
      if (d.id === target.id) {
        return {
          ...d,
          role: 'primary',
          redirectToPrimary: false, // Primary never redirects to itself (prevents redirect loops)
          updatedAt: now
        };
      }
      if (d.role === 'primary') {
        return {
          ...d,
          role: d.domain.endsWith('.myshopify.com') ? 'shopify_fallback' : 'secondary',
          redirectToPrimary: true,
          redirectType: 301,
          updatedAt: now
        };
      }
      return d;
    });

    cfg.primaryDomainId = target.id;
    cfg.primaryDomain = target.domain;
    cfg.updatedAt = now;
    cfg.updatedBy = actor;
    const normalizedPrimarySiteUrl = normalizeCanonicalSiteUrl(`https://${target.domain}`);
    db.seo_marketing.primarySiteUrl = normalizedPrimarySiteUrl;
    db.seo_marketing.technicalSeo.primarySiteUrl = normalizedPrimarySiteUrl;
    invalidateSitemapCache();

    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Changed primary store domain to "${target.domain}"`,
      category: 'security',
      status: 'success',
      details: `Ownership verified. Secondary domains configured to redirect cleanly to https://${target.domain}.`
    });
    writeDb(db);

    return res.json({
      ok: true,
      message: `Primary domain updated to "${target.domain}".`,
      config: cfg
    });
  });

  // Admin: Update Per-Domain Redirect Settings (with loop prevention)
  app.patch('/api/admin/domains/:id', (req, res) => {
    const { actor, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to modify domain redirect settings.`
      });
    }

    const db = readDb();
    const cfg = db.domain_config;
    const idx = cfg.domains.findIndex((d) => d.id === req.params.id);
    if (idx < 0) {
      return res.status(404).json({ ok: false, error: 'Domain not found.' });
    }

    const current = cfg.domains[idx];
    const requestedRedirect = Boolean(req.body?.redirectToPrimary);
    if (current.role === 'primary' && requestedRedirect) {
      return res.status(400).json({
        ok: false,
        error: 'Redirect loop prevented: The primary domain cannot redirect to itself.'
      });
    }

    const now = new Date().toISOString();
    cfg.domains[idx] = {
      ...current,
      redirectToPrimary: current.role === 'primary' ? false : requestedRedirect,
      redirectType: req.body?.redirectType === 302 ? 302 : 301,
      updatedAt: now
    };
    cfg.updatedAt = now;
    cfg.updatedBy = actor;
    writeDb(db);

    return res.json({
      ok: true,
      domain: cfg.domains[idx],
      config: cfg
    });
  });

  // Admin: Remove Secondary Domain
  app.delete('/api/admin/domains/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to remove domains.`
      });
    }

    const db = readDb();
    const cfg = db.domain_config;
    const target = cfg.domains.find((d) => d.id === req.params.id);
    if (!target) {
      return res.status(404).json({ ok: false, error: 'Domain not found.' });
    }
    if (target.role === 'primary' || target.id === cfg.primaryDomainId) {
      return res.status(400).json({
        ok: false,
        error: 'Cannot remove the active Primary Domain. Verify and switch to another primary domain first.'
      });
    }

    const now = new Date().toISOString();
    cfg.domains = cfg.domains.filter((d) => d.id !== req.params.id);
    cfg.updatedAt = now;
    cfg.updatedBy = actor;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Removed secondary domain "${target.domain}"`,
      category: 'security',
      status: 'success',
      details: 'Secondary domain removed from connected domains list.'
    });
    writeDb(db);

    return res.json({
      ok: true,
      config: cfg
    });
  });

  // Admin: Save Global Domain, SSL & Hosting Provider Settings
  app.put('/api/admin/domains/settings', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to save domain & SSL settings.`
      });
    }

    const db = readDb();
    const cfg = db.domain_config;
    const body = req.body || {};
    const now = new Date().toISOString();

    const allowedProviders: HostingProviderType[] = [
      'google_cloud_run',
      'shopify',
      'vercel',
      'cloudflare',
      'custom_server'
    ];

    const prevProvider = cfg.hosting.configuredProvider;
    const prevCustomIp = cfg.hosting.customServerIp;
    const prevCustomCname = cfg.hosting.customCnameTarget;

    if (typeof body.enforceHttps === 'boolean') {
      cfg.enforceHttps = body.enforceHttps;
    }
    if (typeof body.httpToHttpsRedirect === 'boolean') {
      cfg.httpToHttpsRedirect = body.httpToHttpsRedirect;
    }
    if (typeof body.autoRenewSsl === 'boolean') {
      cfg.autoRenewSsl = body.autoRenewSsl;
    }
    if (allowedProviders.includes(body.configuredProvider)) {
      cfg.hosting.configuredProvider = body.configuredProvider;
      cfg.hosting.autoSslSupported =
        body.configuredProvider === 'google_cloud_run' ||
        body.configuredProvider === 'shopify' ||
        body.configuredProvider === 'vercel' ||
        body.configuredProvider === 'cloudflare';
      cfg.hosting.autoRenewSupported = cfg.hosting.autoSslSupported;
    }
    if (typeof body.customServerIp === 'string') {
      cfg.hosting.customServerIp = body.customServerIp.trim();
    }
    if (typeof body.customCnameTarget === 'string') {
      cfg.hosting.customCnameTarget = body.customCnameTarget.trim();
    }

    cfg.hosting.dnsGuideNote = getHostingGuideNote(
      cfg.hosting.configuredProvider,
      cfg.hosting.customServerIp
    );

    const hostingTargetChanged =
      prevProvider !== cfg.hosting.configuredProvider ||
      prevCustomIp !== cfg.hosting.customServerIp ||
      prevCustomCname !== cfg.hosting.customCnameTarget;

    // If hosting target changed, reset cached DNS statuses to pending so we NEVER display stale Verified statuses
    if (hostingTargetChanged) {
      cfg.domains = cfg.domains.map((d) => ({
        ...d,
        status: 'pending',
        ownershipVerified: false,
        dnsRecords: buildRequiredDnsRecords(d.domain, d.verificationToken, cfg.hosting, d.role),
        propagationHint: 'Hosting target changed. Click "Check DNS" to verify records against the new hosting provider.',
        updatedAt: now
      }));
    } else {
      cfg.domains = cfg.domains.map((d) => ({
        ...d,
        ssl: {
          ...d.ssl,
          autoRenew: cfg.autoRenewSsl && cfg.hosting.autoRenewSupported
        }
      }));
    }

    cfg.updatedAt = now;
    cfg.updatedBy = actor;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Saved Domain & SSL settings (Primary: ${cfg.primaryDomain}, Host profile: ${cfg.hosting.configuredProvider}, HTTPS: ${cfg.enforceHttps ? 'On' : 'Off'})`,
      category: 'security',
      status: 'success',
      details: hostingTargetChanged
        ? 'Hosting DNS profile updated; re-verification required.'
        : 'Global HTTPS/SSL preferences saved.'
    });
    writeDb(db);

    return res.json({
      ok: true,
      config: cfg
    });
  });

  // Live Quality Assurance & System Health Audit Endpoint
  app.get('/api/admin/qa-health', (_req, res) => {
    const db = readDb();
    return res.json({
      ok: true,
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: {
        collectionsCount: db.collections.length,
        purchaseOrdersCount: db.purchase_orders.length,
        transfersCount: db.stock_transfers.length,
        stockTransfersCount: db.stock_transfers.length,
        giftCardsCount: db.gift_cards.length,
        suppliersCount: db.suppliers.length,
        connectedSuppliersCount: db.supplier_connections.filter(
          (c) => c.connectionStatus === 'connected'
        ).length,
        importedProductsCount: db.imported_products.length,
        supplierOrdersCount: db.supplier_orders.length,
        exchangeRatesCount: db.exchange_rates.length,
        pricingRulesCount: db.pricing_rules.length,
        customersCount: db.customers.length,
        storeOrdersCount: db.store_orders.length,
        paymentTransactionsCount: Array.isArray(db.payment_transactions) ? db.payment_transactions.length : 0,
        paymentWebhookEventsCount: Array.isArray(db.payment_webhook_events) ? db.payment_webhook_events.length : 0
      }
    });
  });

  // 16b. SEO, AEO, Website Speed, Meta Pixel CAPI, GA4, GSC & Marketing Intelligence Routes
  registerSeoMarketingRoutes(app, getRequestActor);

  // 16c. Complete Content & Media Management System (CMS) Routes
  registerCmsRoutes(app, getRequestActor);

  const invalidateStorefrontCaches = () => {
    cachedBootstrapByScope.homepage = null;
    cachedBootstrapByScope.full = null;
    invalidateSitemapCache();
  };

  // 16d. Customer Authentication, Portal & Admin Customer Management Routes
  registerCustomerRoutes(app, getRequestActor, invalidateStorefrontCaches);

  // 16e. Customer Rating, Review & Admin Moderation Routes
  registerReviewRoutes(app, getRequestActor, invalidateStorefrontCaches);

  // 16f. BanglaXpress Pay Milestone 1 Foundation Routes
  registerPaymentRoutes(app, getRequestActor);

  // Ensure unmatched /api/* endpoints return JSON 404 (never fall through to Vite or SPA HTML)
  app.use('/api', (req, res) => {
    return res.status(404).json({
      ok: false,
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`
    });
  });

  // Global JSON error handler for /api/* routes
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (req.originalUrl.startsWith('/api/')) {
      const status = Number(err?.status || err?.statusCode) || 500;
      return res.status(status).json({
        ok: false,
        error: err?.message || 'Unexpected server error.'
      });
    }
    return next(err);
  });

  // 17. Vite dev middleware or optimized static dist + SSR SEO/Bootstrap injection
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicAistudioDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
    const distAistudioDir = path.join(distDir, 'assets', 'aistudio');
    const distAssetsDir = path.join(distDir, 'assets');

    // Immutable 1-year cache on Vite hashed bundles (/assets/*) and 7-day cache on storefront images
    if (fs.existsSync(distAistudioDir)) {
      app.use('/assets/aistudio', express.static(distAistudioDir, { maxAge: '7d', dotfiles: 'deny' }));
    }
    if (fs.existsSync(publicAistudioDir)) {
      app.use('/assets/aistudio', express.static(publicAistudioDir, { maxAge: '7d', dotfiles: 'deny' }));
    }
    // Bidirectional fallback: serve sibling .png/.jpg/.jpeg if .webp is missing, or .webp if .png/.jpg/.jpeg is missing
    app.get('/assets/aistudio/:filename', (req, res, next) => {
      const rawName = String(req.params.filename || '').split('?')[0];
      if (!rawName || rawName.includes('..') || rawName.includes('/') || !/\.(webp|png|jpe?g)$/i.test(rawName)) {
        return next();
      }
      const dirs = [distAistudioDir, publicAistudioDir];
      const candidateExts = /\.webp$/i.test(rawName) ? ['.png', '.jpg', '.jpeg'] : ['.webp', '.png', '.jpg', '.jpeg'];
      for (const ext of candidateExts) {
        const altName = rawName.replace(/\.(webp|png|jpe?g)$/i, ext);
        if (altName === rawName) continue;
        for (const dir of dirs) {
          const full = path.join(dir, altName);
          if (fs.existsSync(full)) {
            res.setHeader('Cache-Control', 'public, max-age=604800');
            return res.sendFile(full);
          }
        }
      }
      return next();
    });
    if (fs.existsSync(distAssetsDir)) {
      app.use('/assets', express.static(distAssetsDir, { maxAge: '1y', immutable: true, dotfiles: 'deny' }));
    }
    app.use(express.static(distDir, { index: false, maxAge: '1d', dotfiles: 'deny' }));

    let cachedIndexHtml: { mtimeMs: number; html: string } | null = null;
    const getDistIndexHtml = (): string | null => {
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) return null;
      const stat = fs.statSync(indexHtmlPath);
      if (!cachedIndexHtml || cachedIndexHtml.mtimeMs !== stat.mtimeMs) {
        cachedIndexHtml = {
          mtimeMs: stat.mtimeMs,
          html: fs.readFileSync(indexHtmlPath, 'utf8')
        };
      }
      return cachedIndexHtml.html;
    };

    const escapeHtml = (val: string): string =>
      String(val || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const safeSerializeJsonForHtml = (obj: unknown): string =>
      JSON.stringify(obj)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');

    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/api/') ||
        /\.(js|mjs|css|map|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|json|xml|txt)$/i.test(req.path)
      ) {
        return res.status(404).end();
      }

      const template = getDistIndexHtml();
      if (!template) {
        return res.status(404).send('Production build not found. Run npm run build first.');
      }

      let rawPathname = req.path || '/';
      try {
        rawPathname = decodeURIComponent(rawPathname);
      } catch {
        // retain raw pathname
      }
      const pathname = normalizePathname(rawPathname);
      const lowerPath = pathname.toLowerCase();

      const db = readDb();
      const routeInfo = classifyInitialRoute(pathname);
      const bootstrapScope: 'homepage' | 'full' = routeInfo.kind === 'home' ? 'homepage' : 'full';
      const bootstrap = getStorefrontBootstrapData(db, bootstrapScope);
      const primaryDomain = bootstrap.primaryDomain || 'banglaxpress.store';
      const siteOrigin = `https://${primaryDomain}`;
      const storeName = bootstrap.seoPublic?.aeoEntity?.organizationName || 'BanglaXpress';

      const toAbsUrl = (raw?: string): string => {
        if (!raw) return `${siteOrigin}/assets/aistudio/BanglaXpress_H1_d3ff8166.webp`;
        if (/^https?:\/\//i.test(raw)) return raw;
        return `${siteOrigin}${raw.startsWith('/') ? raw : `/${raw}`}`;
      };

      const activeCategories = bootstrap.collections
        .filter(
          (col) =>
            col &&
            col.title &&
            col.published !== false &&
            col.status !== 'archived' &&
            (col.channels ? col.channels.onlineStore !== false : true)
        )
        .map((col) => ({
          id: col.id.startsWith('cat-') ? col.id : `cat-${col.id}`,
          collectionId: col.id,
          name: col.title,
          banglaName: col.title,
          slug: col.slug || getCategorySlug(col.title),
          description: col.description || '',
          iconName: 'Sparkles',
          image: col.image || '/favicon.svg',
          itemCount: 0,
          published: col.published !== false,
          status: col.status || 'active',
          conditionField: col.conditionField,
          conditionOperator: col.conditionOperator,
          conditionValue: col.conditionValue,
          productIds: Array.isArray(col.productIds) ? col.productIds : [],
          excludedProductIds: Array.isArray(col.excludedProductIds) ? col.excludedProductIds : []
        }));

      let httpStatus = 200;
      let pageTitle = `${storeName} - Smart Gadgets & E-Commerce Bangladesh`;
      let pageDesc =
        bootstrap.seoPublic?.aeoEntity?.businessDescription ||
        'A modern Bangladeshi e-commerce platform featuring fast express delivery, cash on delivery, bKash, Nagad & BanglaQR payments, flash deals, order tracking, and a product catalog.';
      let canonicalUrl = `${siteOrigin}${pathname === '/' ? '/' : pathname}`;
      let robotsContent = 'index, follow';
      let ogType = 'website';
      let ogImage = `${siteOrigin}/assets/aistudio/BanglaXpress_H1_d3ff8166.webp`;
      let preloadImageHref = '';
      let extraJsonLd = '';

      let resolvedProduct: Product | null = null;
      let resolvedCollectionName: string | null = null;
      let resolvedCmsSlug: string | null = null;
      let resolvedStaticSeoPath: string | null = null;
      let notFoundPath: string | null = null;

      const findCmsMatch = () =>
        bootstrap.cmsPublic?.pages?.find(
          (pg) =>
            pg.slug.toLowerCase() === lowerPath ||
            (pg.slugBn && pg.slugBn.toLowerCase() === lowerPath)
        );

      const findStaticSeoMatch = () =>
        bootstrap.seoPublic?.pagesMetadata?.find(
          (pm) =>
            pm.path.toLowerCase() === lowerPath &&
            (pm.pageType === 'blog' || pm.pageType === 'landing' || pm.pageType === 'static') &&
            pm.path !== '/'
        );

      if (routeInfo.kind === 'private') {
        robotsContent = 'noindex, nofollow';
        const privateLabels: Record<string, string> = {
          '/admin': `Shop Admin Panel | ${storeName}`,
          '/login': `Customer Login | ${storeName}`,
          '/register': `Create Account | ${storeName}`,
          '/signin': `Customer Login | ${storeName}`,
          '/signup': `Create Account | ${storeName}`,
          '/account': `My Account | ${storeName}`,
          '/orders': `My Orders | ${storeName}`,
          '/cart': `Shopping Cart | ${storeName}`,
          '/checkout': `Express Checkout | ${storeName}`,
          '/wishlist': `My Wishlist | ${storeName}`,
          '/compare': `Compare Products | ${storeName}`,
          '/search': `Search Products | ${storeName}`,
          '/payment/success': `Payment Verification | ${storeName}`,
          '/payment/cancel': `Payment Cancelled | ${storeName}`
        };
        pageTitle = privateLabels[routeInfo.pathname] || `${storeName}`;
      } else if (routeInfo.kind === 'all-products') {
        resolvedCollectionName = 'all';
        pageTitle = `All Products | ${storeName}`;
        pageDesc = `Explore all verified gadgets, electronics, fashion & lifestyle products at ${storeName} with Cash on Delivery across Bangladesh.`;
        canonicalUrl = `${siteOrigin}/all-products`;
      } else if (routeInfo.kind === 'flash-deals') {
        resolvedCollectionName = 'Flash Deals';
        pageTitle = `Flash Deals | ${storeName}`;
        pageDesc = `Limited-time Flash Deals on authentic smart gadgets & electronics at ${storeName} Bangladesh.`;
        canonicalUrl = `${siteOrigin}/flash-deals`;
      } else if (routeInfo.kind === 'cms') {
        const cmsPg = findCmsMatch();
        resolvedCmsSlug = cmsPg ? cmsPg.slug : pathname;
        pageTitle = cmsPg?.seo?.seoTitleEn || (cmsPg ? `${cmsPg.titleEn} | ${storeName}` : pageTitle);
        pageDesc = cmsPg?.seo?.metaDescriptionEn || cmsPg?.descriptionEn || pageDesc;
        if (cmsPg?.featuredImage) ogImage = toAbsUrl(cmsPg.featuredImage);
      } else if (routeInfo.kind === 'static-seo') {
        const staticSeo = findStaticSeoMatch();
        if (staticSeo) {
          resolvedStaticSeoPath = staticSeo.path;
          pageTitle = staticSeo.seoTitle || `${staticSeo.entityName} | ${storeName}`;
          pageDesc = staticSeo.metaDescription || pageDesc;
          robotsContent = `${staticSeo.robotsIndex || 'index'}, ${staticSeo.robotsFollow || 'follow'}`;
          ogType = staticSeo.pageType === 'blog' ? 'article' : 'website';
          if (staticSeo.ogImage) ogImage = toAbsUrl(staticSeo.ogImage);
        } else {
          httpStatus = 404;
          notFoundPath = pathname;
          robotsContent = 'noindex, nofollow';
          pageTitle = `404 Page Not Found | ${storeName}`;
        }
      } else if (routeInfo.kind === 'collection-explicit') {
        const resolvedCol = resolveCategoryBySlug(routeInfo.slug, activeCategories as any, bootstrap.products);
        if (resolvedCol) {
          resolvedCollectionName = resolvedCol.name;
          const displayCol = resolvedCol.name === 'all' ? 'All Products' : resolvedCol.name;
          pageTitle = `${displayCol} | ${storeName}`;
          pageDesc = `Shop authentic ${displayCol} products at best price in Bangladesh with Cash on Delivery from ${storeName}.`;
          canonicalUrl =
            resolvedCol.name === 'all'
              ? `${siteOrigin}/all-products`
              : `${siteOrigin}/${getCategorySlug(resolvedCol.name)}`;
        } else {
          httpStatus = 404;
          notFoundPath = pathname;
          robotsContent = 'noindex, nofollow';
          pageTitle = `404 Page Not Found | ${storeName}`;
        }
      } else if (routeInfo.kind === 'product') {
        const matchedProd = matchProductForRoute(
          bootstrap.products,
          routeInfo.categorySlug,
          routeInfo.productSlug,
          routeInfo.pathname
        );
        if (matchedProd) {
          resolvedProduct = matchedProd;
          const prodHandle = matchedProd.seo?.handle || matchedProd.slug || matchedProd.name;
          const canonicalProdPath = getProductPath(matchedProd.category, prodHandle);
          canonicalUrl = `${siteOrigin}${canonicalProdPath}`;
          pageTitle = matchedProd.seo?.title || `${matchedProd.name} | ${storeName}`;
          pageDesc =
            matchedProd.seo?.description ||
            matchedProd.shortDescription ||
            `${matchedProd.name} — Price ৳${matchedProd.price} at ${storeName}. Cash on Delivery across Bangladesh.`;
          ogType = 'product';
          const authoritativeImgs =
            Array.isArray(matchedProd.mediaItems) && matchedProd.mediaItems.length > 0
              ? [...matchedProd.mediaItems]
                  .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                  .map((m) => upgradeStorefrontImageUrl(m.url))
                  .filter(Boolean)
              : (matchedProd.images || [])
                  .map((u) => upgradeStorefrontImageUrl(u))
                  .filter((u) => Boolean(u) && !u.startsWith('data:image/svg+xml'));
          const coverImg = authoritativeImgs[0] || '';
          if (coverImg) {
            ogImage = toAbsUrl(coverImg);
            preloadImageHref = coverImg;
          }
          const breadcrumbData = {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
              {
                '@type': 'ListItem',
                position: 2,
                name: matchedProd.category,
                item: `${siteOrigin}/${getCategorySlug(matchedProd.category)}`
              },
              { '@type': 'ListItem', position: 3, name: matchedProd.name, item: canonicalUrl }
            ]
          };
          const liveStats = computeReviewStatsFromList(matchedProd.id, db.customer_reviews || []);
          const productSchema: Record<string, unknown> = {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: matchedProd.name,
            image: authoritativeImgs.map(toAbsUrl),
            description: pageDesc,
            sku: matchedProd.sku || matchedProd.id,
            brand: { '@type': 'Brand', name: matchedProd.brand || storeName },
            offers: {
              '@type': 'Offer',
              url: canonicalUrl,
              priceCurrency: 'BDT',
              price: String(matchedProd.price),
              availability: matchedProd.inStock
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock'
            }
          };
          if (liveStats.totalReviews > 0 && liveStats.averageRating > 0) {
            productSchema.aggregateRating = {
              '@type': 'AggregateRating',
              ratingValue: String(liveStats.averageRating),
              reviewCount: String(liveStats.totalReviews),
              bestRating: '5',
              worstRating: '1'
            };
          }
          extraJsonLd = `<script type="application/ld+json">${safeSerializeJsonForHtml(productSchema)}</script><script type="application/ld+json">${safeSerializeJsonForHtml(breadcrumbData)}</script>`;
        } else {
          const cmsFallback = findCmsMatch();
          const staticSeoFallback = findStaticSeoMatch();
          if (cmsFallback) {
            resolvedCmsSlug = cmsFallback.slug;
            pageTitle = cmsFallback.seo?.seoTitleEn || `${cmsFallback.titleEn} | ${storeName}`;
            pageDesc = cmsFallback.seo?.metaDescriptionEn || cmsFallback.descriptionEn || pageDesc;
          } else if (staticSeoFallback) {
            resolvedStaticSeoPath = staticSeoFallback.path;
            pageTitle = staticSeoFallback.seoTitle || `${staticSeoFallback.entityName} | ${storeName}`;
            pageDesc = staticSeoFallback.metaDescription || pageDesc;
          } else {
            httpStatus = 404;
            notFoundPath = pathname;
            robotsContent = 'noindex, nofollow';
            pageTitle = `404 Product Not Found | ${storeName}`;
          }
        }
      } else if (routeInfo.kind === 'collection-or-page') {
        const cmsPg = findCmsMatch();
        const staticSeo = !cmsPg ? findStaticSeoMatch() : undefined;
        const resolvedCol =
          !cmsPg && !staticSeo
            ? resolveCategoryBySlug(routeInfo.slug, activeCategories as any, bootstrap.products)
            : null;
        if (cmsPg) {
          resolvedCmsSlug = cmsPg.slug;
          pageTitle = cmsPg.seo?.seoTitleEn || `${cmsPg.titleEn} | ${storeName}`;
          pageDesc = cmsPg.seo?.metaDescriptionEn || cmsPg.descriptionEn || pageDesc;
          if (cmsPg.featuredImage) ogImage = toAbsUrl(cmsPg.featuredImage);
        } else if (staticSeo) {
          resolvedStaticSeoPath = staticSeo.path;
          pageTitle = staticSeo.seoTitle || `${staticSeo.entityName} | ${storeName}`;
          pageDesc = staticSeo.metaDescription || pageDesc;
          robotsContent = `${staticSeo.robotsIndex || 'index'}, ${staticSeo.robotsFollow || 'follow'}`;
          ogType = staticSeo.pageType === 'blog' ? 'article' : 'website';
        } else if (resolvedCol) {
          resolvedCollectionName = resolvedCol.name;
          const displayCol = resolvedCol.name === 'all' ? 'All Products' : resolvedCol.name;
          pageTitle = `${displayCol} | ${storeName}`;
          pageDesc = `Shop authentic ${displayCol} products at best price in Bangladesh with Cash on Delivery from ${storeName}.`;
          canonicalUrl =
            resolvedCol.name === 'all'
              ? `${siteOrigin}/all-products`
              : `${siteOrigin}/${getCategorySlug(resolvedCol.name)}`;
        } else if (KNOWN_CMS_PATHS.has(lowerPath)) {
          resolvedCmsSlug = pathname;
        } else {
          httpStatus = 404;
          notFoundPath = pathname;
          robotsContent = 'noindex, nofollow';
          pageTitle = `404 Page Not Found | ${storeName}`;
        }
      } else {
        // Home route: preload the first visible hero banner
        const firstBannerUrl =
          bootstrap.cmsPublic?.heroBanners?.[0]?.desktopImageUrl ||
          '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp';
        preloadImageHref = upgradeStorefrontImageUrl(firstBannerUrl);
        if (preloadImageHref) {
          ogImage = toAbsUrl(preloadImageHref);
        }
      }

      const inlineProducts =
        bootstrap.products.length <= 200
          ? bootstrap.products
          : Array.from(
              new Map(
                [
                  ...(resolvedProduct ? [resolvedProduct] : []),
                  ...bootstrap.products.slice(0, 60)
                ].map((p) => [p.id, p])
              ).values()
            );

      const clientBootstrap = {
        version: bootstrap.version,
        scope: bootstrapScope,
        primaryDomain,
        products: inlineProducts,
        productsPartial: bootstrap.products.length > 200,
        collections: bootstrap.collections,
        cmsPublic: bootstrap.cmsPublic,
        seoPublic: bootstrap.seoPublic,
        footerConfig: bootstrap.footerConfig,
        themeConfig: bootstrap.themeConfig,
        storePublicConfig: bootstrap.storePublicConfig,
        vendorPaymentRules: bootstrap.vendorPaymentRules,
        coupons: bootstrap.coupons,
        resolvedProduct,
        resolvedCollectionName,
        resolvedCmsSlug,
        resolvedStaticSeoPath,
        notFoundPath
      };

      let html = template;
      // Strip static fallback H1 preload during SSR (SSR injects the exact route/banner preload below)
      html = html.replace(/<link[^>]+data-bx-home-preload[^>]*>\s*/gi, '');
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
      html = html.replace(
        /<meta\s+name=["']description["'][^>]*>/i,
        `<meta name="description" content="${escapeHtml(pageDesc)}" />`
      );
      html = html.replace(
        /<meta\s+property=["']og:title["'][^>]*>/i,
        `<meta property="og:title" content="${escapeHtml(pageTitle)}" />`
      );
      html = html.replace(
        /<meta\s+property=["']og:description["'][^>]*>/i,
        `<meta property="og:description" content="${escapeHtml(pageDesc)}" />`
      );
      html = html.replace(
        /<meta\s+property=["']og:type["'][^>]*>/i,
        `<meta property="og:type" content="${escapeHtml(ogType)}" />`
      );

      const headInjections = [
        `<meta name="robots" content="${escapeHtml(robotsContent)}" />`,
        `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
        `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
        `<meta property="og:image" content="${escapeHtml(ogImage)}" />`,
        `<meta name="twitter:title" content="${escapeHtml(pageTitle)}" />`,
        `<meta name="twitter:description" content="${escapeHtml(pageDesc)}" />`,
        `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`,
        preloadImageHref
          ? `<link rel="preload" as="image" href="${escapeHtml(preloadImageHref)}" fetchpriority="high" />`
          : '',
        extraJsonLd,
        `<script>window.__BX_BOOTSTRAP__=${safeSerializeJsonForHtml(clientBootstrap)};</script>`
      ]
        .filter(Boolean)
        .join('\n    ');

      html = html.replace(/<\/head>/i, `    ${headInjections}\n  </head>`);

      const mpCfg = bootstrap.seoPublic?.metaPixel;
      const safePixelId =
        mpCfg?.pixelId && /^\d{5,30}$/.test(mpCfg.pixelId.trim()) ? mpCfg.pixelId.trim() : '';
      const isAdminRoute = lowerPath === '/admin' || lowerPath.startsWith('/admin/');
      const shouldInjectInlinePixel = Boolean(
        !isAdminRoute && mpCfg?.enabled && safePixelId && !mpCfg.requireUserConsent
      );
      if (shouldInjectInlinePixel) {
        const trackPvLine =
          mpCfg?.enabledEvents?.PageView !== false
            ? `fbq('track', 'PageView', {}, { eventID: window.__BX_INITIAL_PV_EVENT_ID__ });`
            : '';
        const pixelScriptBlock = [
          '<!-- Meta Pixel Code -->',
          '<script>',
          '!function(f,b,e,v,n,t,s)',
          '{if(f.fbq)return;n=f.fbq=function(){n.callMethod?',
          'n.callMethod.apply(n,arguments):n.queue.push(arguments)};',
          'if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version=\'2.0\';',
          'n.queue=[];t=b.createElement(e);t.async=!0;',
          't.src=v;s=b.getElementsByTagName(e)[0];',
          's.parentNode.insertBefore(t,s)}(window, document,\'script\',',
          '\'https://connect.facebook.net/en_US/fbevents.js\');',
          `window.__BX_INITIAL_PIXEL_ID__='${safePixelId}';`,
          `window.__BX_INITIAL_PV_EVENT_ID__='bx_PageView_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);`,
          `fbq('init', '${safePixelId}');`,
          trackPvLine,
          '</script>',
          '<!-- End Meta Pixel Code -->'
        ]
          .filter(Boolean)
          .join('\n    ');
        const pixelNoscriptBlock =
          mpCfg?.enabledEvents?.PageView !== false
            ? `<noscript><img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${safePixelId}&ev=PageView&noscript=1" /></noscript>`
            : '';
        html = html.replace(
          /<!-- BX_META_PIXEL_SCRIPT_START -->[\s\S]*?<!-- BX_META_PIXEL_SCRIPT_END -->/i,
          pixelScriptBlock
        );
        html = html.replace(
          /<!-- BX_META_PIXEL_NOSCRIPT_START -->[\s\S]*?<!-- BX_META_PIXEL_NOSCRIPT_END -->/i,
          pixelNoscriptBlock
        );
      } else {
        html = html.replace(
          /<!-- BX_META_PIXEL_SCRIPT_START -->[\s\S]*?<!-- BX_META_PIXEL_SCRIPT_END -->\s*/i,
          ''
        );
        html = html.replace(
          /<!-- BX_META_PIXEL_NOSCRIPT_START -->[\s\S]*?<!-- BX_META_PIXEL_NOSCRIPT_END -->\s*/i,
          ''
        );
      }

      res.status(httpStatus);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(html);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[BanglaXpress Server] Running on http://0.0.0.0:${PORT}`);
    startSyncSchedulerLoop();
    startContactEmailQueueLoop();
    startZiniPayReconciliationScheduler();
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE' && PORT !== 3000) {
      console.warn(`[BanglaXpress Server] Port ${PORT} in use, switching to port 3000...`);
      app.listen(3000, '0.0.0.0', () => {
        console.log(`[BanglaXpress Server] Running on http://0.0.0.0:3000`);
        startSyncSchedulerLoop();
        startContactEmailQueueLoop();
        startZiniPayReconciliationScheduler();
      });
    } else {
      console.error('[BanglaXpress Server] Failed to listen:', err);
    }
  });
}

startServer();
