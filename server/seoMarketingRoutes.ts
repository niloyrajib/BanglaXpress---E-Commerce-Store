import type { Express, Request, Response } from 'express';
import type { AdminRole, RolePermissions } from '../src/types/dropship.ts';
import type {
  AeoEntityConfig,
  AeoPageRecord,
  DateRangeSelection,
  IntegrationProviderId,
  MetaStandardEventName,
  RedirectRuleRecord,
  SeoPageMetadataRecord,
  SeoPageType,
  SpeedOptimizationConfig
} from '../src/types/seoMarketing.ts';
import { decryptSecret, encryptSecret } from './crypto.ts';
import { appendAuditLog, readDb, writeDb, type DropshipDatabaseState } from './db.ts';
import {
  appendSeoSyncLog,
  buildSeoMarketingBootstrap,
  buildSitemapBundle,
  buildUnifiedPagesList,
  clearProviderCache,
  fetchRealGa4Report,
  fetchRealGscReport,
  fetchRealMetaAdsReport,
  invalidateSitemapCache,
  normalizeCanonicalSiteUrl,
  processMetaCapiEvent,
  runAiPerformanceRecommendations,
  runAiSeoWriter,
  runLivePageSpeedInsights,
  runRealAeoAudit,
  runRealSiteSeoAudit,
  slugifyText,
  validateRedirectRules,
  validateRobotsTxtSafety
} from './seoMarketingService.ts';

type GetActorFn = (req: Request) => { actor: string; role: AdminRole; permissions: RolePermissions };

function parseDateRangeQuery(req: Request): DateRangeSelection {
  const today = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const preset = String(req.query.preset || '30d') as DateRangeSelection['preset'];
  const endQ = String(req.query.endDate || '');
  const startQ = String(req.query.startDate || '');

  if (startQ && endQ && /^\d{4}-\d{2}-\d{2}$/.test(startQ) && /^\d{4}-\d{2}-\d{2}$/.test(endQ)) {
    return {
      preset,
      startDate: startQ,
      endDate: endQ,
      comparePrevious: req.query.compare === 'true'
    };
  }

  const end = new Date(today);
  const start = new Date(today);
  if (preset === 'today') {
    // same day
  } else if (preset === 'yesterday') {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  } else if (preset === '7d') {
    start.setDate(start.getDate() - 6);
  } else if (preset === '28d') {
    start.setDate(start.getDate() - 27);
  } else if (preset === '90d') {
    start.setDate(start.getDate() - 89);
  } else {
    start.setDate(start.getDate() - 29);
  }

  return {
    preset,
    startDate: fmt(start),
    endDate: fmt(end),
    comparePrevious: req.query.compare === 'true'
  };
}

export function buildPublicSeoPixelConfig(
  db: DropshipDatabaseState,
  options?: { leanHomepage?: boolean }
) {
  const s = db.seo_marketing;
  const lean = Boolean(options?.leanHomepage);
  return {
    ok: true,
    primarySiteUrl: s.technicalSeo.primarySiteUrl || s.primarySiteUrl,
    aeoEntity: s.aeoEntity,
    aeoPages: lean ? (s.aeoPages || []).filter((ap) => ap.path === '/') : s.aeoPages,
    pagesMetadata: lean
      ? (s.pagesMetadata || []).filter((pm) => pm.path === '/')
      : s.pagesMetadata,
    speedPublicHints: {
      enableLazyLoadingImages: s.speedConfig.enableLazyLoadingImages,
      enableResponsiveSrcset: s.speedConfig.enableResponsiveSrcset,
      preferWebpAvifHints: s.speedConfig.preferWebpAvifHints,
      cdnEnabled: s.speedConfig.cdnEnabled,
      cdnBaseUrl: s.speedConfig.cdnBaseUrl
    },
    metaPixel: {
      pixelId: s.metaPixel.pixelId,
      pageId: s.metaPixel.pageId || '',
      enabled: s.metaPixel.enabled,
      capiEnabled: s.metaPixel.capiEnabled,
      requireUserConsent: s.metaPixel.requireUserConsent,
      consentBannerText: s.metaPixel.consentBannerText,
      enabledEvents: s.metaPixel.enabledEvents,
      deduplicationEnabled: s.metaPixel.deduplicationEnabled,
      orderPurchaseDedupEnabled: s.metaPixel.orderPurchaseDedupEnabled
    }
  };
}

export function registerSeoMarketingRoutes(app: Express, getRequestActor: GetActorFn): void {
  // 1. Custom 301/302 Redirect Middleware (loop-safe, skips /api/* and assets)
  app.use((req, res, next) => {
    if (
      req.method !== 'GET' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/@') ||
      req.path.startsWith('/src/') ||
      req.path.startsWith('/node_modules/')
    ) {
      return next();
    }
    const db = readDb();
    const redirects = db.seo_marketing?.technicalSeo?.redirects || [];
    if (!redirects.length) return next();

    const normPath = req.path.toLowerCase();
    const matched = redirects.find(
      (r) => r.enabled && r.fromPath.trim().toLowerCase() === normPath
    );
    if (matched && matched.toPath && matched.toPath.trim().toLowerCase() !== normPath) {
      matched.hits = (matched.hits || 0) + 1;
      writeDb(db);
      return res.redirect(matched.statusCode === 302 ? 302 : 301, matched.toPath.trim());
    }
    return next();
  });

  // 2. Public Dynamic XML Sitemap (/sitemap.xml + child sub-sitemaps)
  const serveSitemapXml = (res: Response, xml: string | undefined) => {
    if (!xml) {
      return res.status(404).type('text/plain').send('Requested sitemap file not found.');
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(xml);
  };

  app.get('/sitemap.xml', (_req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled in Technical SEO settings.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    seoState.technicalSeo.sitemapLastStatus = bundle.status;
    return serveSitemapXml(res, bundle.mainXml);
  });

  app.get('/sitemap-pages.xml', (_req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return serveSitemapXml(res, bundle.pagesXml);
  });

  app.get('/sitemap-collections.xml', (_req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return serveSitemapXml(res, bundle.collectionsXml);
  });

  app.get('/sitemap-blogs.xml', (_req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return serveSitemapXml(res, bundle.blogsXml);
  });

  app.get('/sitemap-products.xml', (_req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return serveSitemapXml(res, bundle.productsSitemaps[0]);
  });

  app.get('/sitemap-products-:page.xml', (req, res) => {
    const db = readDb();
    const seoState = db.seo_marketing;
    if (!seoState.technicalSeo.sitemapEnabled) {
      return res.status(404).type('text/plain').send('Sitemap is currently disabled.');
    }
    const pageNum = Number(req.params.page);
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      return res.status(404).type('text/plain').send('Invalid sitemap page.');
    }
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return serveSitemapXml(res, bundle.productsSitemaps[pageNum - 1]);
  });

  // 3. Public Dynamic Robots.txt (/robots.txt)
  app.get('/robots.txt', (_req, res) => {
    const db = readDb();
    const content = db.seo_marketing?.technicalSeo?.robotsTxt || 'User-agent: *\nAllow: /\n';
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(content);
  });

  // 4. Public Safe Storefront SEO, AEO & Meta Pixel Config (ZERO secrets exposed)
  app.get('/api/seo/public-config', (_req, res) => {
    const db = readDb();
    return res.json(buildPublicSeoPixelConfig(db));
  });

  // 5. Public 404 Error Logger
  app.post('/api/seo/log-404', (req, res) => {
    const rawPath = String(req.body?.path || '').trim().slice(0, 260);
    if (!rawPath || !rawPath.startsWith('/')) {
      return res.status(400).json({ ok: false, error: 'Valid path required.' });
    }
    const db = readDb();
    const logs = db.seo_marketing.technicalSeo.notFoundLogs;
    const now = new Date().toISOString();
    const existing = logs.find((l) => l.path.toLowerCase() === rawPath.toLowerCase());
    if (existing) {
      existing.hits += 1;
      existing.lastSeenAt = now;
      if (req.body?.referrer) existing.referrer = String(req.body.referrer).slice(0, 200);
    } else {
      logs.unshift({
        id: `nf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        path: rawPath,
        referrer: String(req.body?.referrer || req.headers.referer || '').slice(0, 200),
        userAgent: String(req.headers['user-agent'] || '').slice(0, 160),
        hits: 1,
        firstSeenAt: now,
        lastSeenAt: now
      });
      if (logs.length > 200) db.seo_marketing.technicalSeo.notFoundLogs = logs.slice(0, 200);
    }
    writeDb(db);
    return res.json({ ok: true });
  });

  // 6. Public Storefront Meta Conversions API (CAPI) Event Proxy
  app.post('/api/meta/capi/event', async (req, res) => {
    try {
      const db = readDb();
      const body = req.body || {};
      const eventName = String(body.eventName || 'PageView') as MetaStandardEventName;
      const clientIp =
        String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
          .split(',')[0]
          .trim() || undefined;
      const userAgent = String(req.headers['user-agent'] || '').trim() || undefined;

      const log = await processMetaCapiEvent(db.seo_marketing, {
        eventName,
        eventId: String(body.eventId || ''),
        orderId: body.orderId ? String(body.orderId) : undefined,
        browserFired: Boolean(body.browserFired),
        consentGranted: body.consentGranted !== false,
        pageUrl: body.pageUrl ? String(body.pageUrl) : undefined,
        valueBDT: typeof body.valueBDT === 'number' ? body.valueBDT : undefined,
        currency: body.currency ? String(body.currency) : 'BDT',
        contentIds: Array.isArray(body.contentIds) ? body.contentIds.map(String) : undefined,
        contentName: body.contentName ? String(body.contentName) : undefined,
        searchString: body.searchString ? String(body.searchString) : undefined,
        numItems: typeof body.numItems === 'number' ? body.numItems : undefined,
        userData: {
          ...(body.userData || {}),
          clientIp,
          userAgent
        }
      });
      writeDb(db);
      return res.json({ ok: true, eventLog: log });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'CAPI dispatch failed' });
    }
  });

  // 7. Google OAuth 2.0 Callback Endpoint (for GA4 & Search Console)
  app.get('/api/oauth/google/callback', async (req, res) => {
    const code = String(req.query.code || '');
    const stateParam = String(req.query.state || 'gsc') as IntegrationProviderId;
    const errorParam = String(req.query.error || '');

    if (errorParam) {
      return res
        .status(400)
        .send(`<html><body style="font-family:sans-serif;padding:32px"><h2>Google OAuth Cancelled</h2><p>${errorParam}</p><p>You may close this tab and return to BanglaXpress Admin.</p></body></html>`);
    }

    if (!code) {
      return res.status(400).send('Missing OAuth authorization code.');
    }

    const db = readDb();
    const provider: IntegrationProviderId = stateParam === 'ga4' ? 'ga4' : 'gsc';
    const cred = db.seo_marketing.integrations.find((i) => i.provider === provider);
    if (!cred) return res.status(404).send('Integration provider not found.');

    const clientId =
      (cred.encryptedClientId ? decryptSecret(cred.encryptedClientId) : '') ||
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      '';
    const clientSecret =
      (cred.encryptedClientSecret ? decryptSecret(cred.encryptedClientSecret) : '') ||
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      '';
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
    const redirectUri = `${proto}://${req.headers.host}/api/oauth/google/callback`;

    if (!clientId || !clientSecret) {
      return res
        .status(400)
        .send('Google OAuth Client ID and Client Secret must be saved in Integration Settings before completing OAuth.');
    }

    try {
      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code'
        }).toString()
      });
      const tokenData = await tokenResp.json();
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData?.error_description || tokenData?.error || 'OAuth token exchange failed');
      }

      const now = new Date().toISOString();
      cred.encryptedAccessToken = encryptSecret(tokenData.access_token);
      if (tokenData.refresh_token) {
        cred.encryptedRefreshToken = encryptSecret(tokenData.refresh_token);
      }
      cred.tokenExpiresAt = new Date(
        Date.now() + (Number(tokenData.expires_in) || 3500) * 1000
      ).toISOString();
      cred.connected = true;
      cred.status = 'connected';
      cred.lastError = null;
      cred.updatedAt = now;
      cred.updatedBy = 'Google OAuth 2.0';

      appendSeoSyncLog(db.seo_marketing, {
        provider,
        action: `Connected ${cred.accountLabel} via Google OAuth 2.0`,
        status: 'success',
        details: 'OAuth 2.0 access and refresh tokens stored encrypted on server.',
        actor: 'Admin'
      });
      clearProviderCache(provider);
      writeDb(db);

      return res.send(
        `<html><body style="font-family:sans-serif;padding:32px;text-align:center"><h2 style="color:#006B3C">Connected ${cred.accountLabel} Successfully</h2><p>Tokens are encrypted on the BanglaXpress server. Return to your Admin Panel and click Refresh.</p></body></html>`
      );
    } catch (err: any) {
      cred.lastError = err?.message || 'OAuth callback error';
      cred.status = 'error';
      writeDb(db);
      return res
        .status(400)
        .send(`<html><body style="font-family:sans-serif;padding:32px"><h2>OAuth Connection Failed</h2><p>${cred.lastError}</p></body></html>`);
    }
  });

  // ============================================================
  // ADMIN API ROUTES (/api/admin/seo-marketing/*)
  // ============================================================

  // A. Bootstrap complete SEO, AEO, Technical, Speed, Pixel & Integrations state
  app.get('/api/admin/seo-marketing/bootstrap', (_req, res) => {
    const db = readDb();
    const payload = buildSeoMarketingBootstrap(
      db.seo_marketing,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    return res.json({ ok: true, data: payload });
  });

  // B. Re-run real SEO & AEO catalog audit
  app.post('/api/admin/seo-marketing/audit/run', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const pages = buildUnifiedPagesList(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );
    const seoAudit = runRealSiteSeoAudit(pages, seoState.technicalSeo);
    const aeoAudit = runRealAeoAudit(pages, seoState.aeoEntity, seoState.aeoPages);
    seoState.lastSyncedAt = new Date().toISOString();

    appendSeoSyncLog(seoState, {
      provider: 'seo_audit',
      action: `Completed full site SEO & AEO audit (${seoAudit.totalPagesAudited} pages)`,
      status: seoAudit.criticalIssuesCount > 0 ? 'warning' : 'success',
      details: `SEO Health: ${seoAudit.overallHealthScore}/100 · AEO Score: ${aeoAudit.overallAeoScore}/100 · Critical Issues: ${seoAudit.criticalIssuesCount}`,
      actor
    });
    writeDb(db);

    return res.json({
      ok: true,
      seoAudit,
      aeoAudit,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // B2. Regenerate & Cache-Bust Dynamic XML Sitemap Bundle
  app.post('/api/admin/seo-marketing/sitemap/regenerate', (req, res) => {
    const { actor, role } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    invalidateSitemapCache();
    const bundle = buildSitemapBundle(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || [],
      true
    );
    seoState.technicalSeo.sitemapLastStatus = bundle.status;
    appendSeoSyncLog(seoState, {
      provider: 'technical_seo',
      action: `Regenerated XML sitemap (${bundle.status.totalUrls} indexable URLs)`,
      status: 'success',
      details: `Products: ${bundle.status.counts.products} · Collections: ${bundle.status.counts.collections} · Pages: ${bundle.status.counts.pages} · Blogs: ${bundle.status.counts.blogs}`,
      actor
    });
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Regenerated dynamic XML sitemap (${bundle.status.totalUrls} URLs)`,
      category: 'publish',
      status: 'success',
      details: bundle.status.isSitemapIndex ? 'Served as sitemap index' : 'Served as urlset'
    });
    writeDb(db);

    return res.json({
      ok: true,
      sitemapStatus: bundle.status,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // C. Save / Update SEO Metadata for any page (Product, Category, Collection, Brand, Blog, Landing, Static)
  app.put('/api/admin/seo-marketing/metadata', (req, res) => {
    const { actor, role } = getRequestActor(req);
    const body = req.body as Partial<SeoPageMetadataRecord>;
    if (!body?.pageKey) {
      return res.status(400).json({ ok: false, error: 'pageKey is required.' });
    }

    const db = readDb();
    const seoState = db.seo_marketing;
    const now = new Date().toISOString();
    const site = (seoState.technicalSeo.primarySiteUrl || seoState.primarySiteUrl).replace(/\/+$/, '');

    const cleanPath = body.path
      ? body.path.startsWith('/')
        ? body.path
        : `/${body.path}`
      : `/${slugifyText(body.slug || body.entityName || 'page')}`;

    const record: SeoPageMetadataRecord = {
      pageKey: String(body.pageKey),
      pageType: (body.pageType || 'static') as SeoPageType,
      entityId: String(body.entityId || body.pageKey),
      entityName: String(body.entityName || 'Untitled Page'),
      slug: String(body.slug || slugifyText(body.entityName || 'page')),
      path: cleanPath,
      seoTitle: String(body.seoTitle || '').trim(),
      metaDescription: String(body.metaDescription || '').trim(),
      focusKeyword: String(body.focusKeyword || '').trim(),
      secondaryKeywords: Array.isArray(body.secondaryKeywords)
        ? body.secondaryKeywords.map((k) => String(k).trim()).filter(Boolean)
        : [],
      canonicalUrl: String(body.canonicalUrl || `${site}${cleanPath}`).trim(),
      ogTitle: String(body.ogTitle || body.seoTitle || '').trim(),
      ogDescription: String(body.ogDescription || body.metaDescription || '').trim(),
      ogImage: String(body.ogImage || '').trim(),
      robotsIndex: body.robotsIndex === 'noindex' ? 'noindex' : 'index',
      robotsFollow: body.robotsFollow === 'nofollow' ? 'nofollow' : 'follow',
      h1Heading: body.h1Heading ? String(body.h1Heading).trim() : undefined,
      bodyContent: typeof body.bodyContent === 'string' ? body.bodyContent : undefined,
      imageAlts: Array.isArray(body.imageAlts) ? body.imageAlts : undefined,
      updatedAt: now,
      updatedBy: actor
    };

    const idx = seoState.pagesMetadata.findIndex((p) => p.pageKey === record.pageKey);
    if (idx >= 0) seoState.pagesMetadata[idx] = record;
    else seoState.pagesMetadata.unshift(record);

    // Sync directly back to persisted custom_products if this is a product page
    if (record.pageType === 'product' && Array.isArray(db.custom_products)) {
      const pIdx = db.custom_products.findIndex((p) => p.id === record.entityId);
      if (pIdx >= 0) {
        db.custom_products[pIdx] = {
          ...db.custom_products[pIdx],
          slug: record.slug,
          seo: {
            ...(db.custom_products[pIdx].seo || {}),
            title: record.seoTitle,
            description: record.metaDescription,
            keywords: [record.focusKeyword, ...record.secondaryKeywords].filter(Boolean).join(', '),
            ogTitle: record.ogTitle,
            ogDescription: record.ogDescription,
            ogImage: record.ogImage,
            url: record.canonicalUrl
          }
        };
      }
    }

    appendSeoSyncLog(seoState, {
      provider: 'seo_audit',
      action: `Updated SEO metadata for "${record.entityName}" (${record.pageType})`,
      status: 'success',
      details: `Path: ${record.path} · Robots: ${record.robotsIndex}, ${record.robotsFollow}`,
      actor
    });
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Saved SEO metadata for ${record.pageKey}`,
      category: 'publish',
      status: 'success',
      details: record.seoTitle
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      record,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // C2. Create a new Blog / Landing / Static page entry in SEO Manager
  app.post('/api/admin/seo-marketing/pages/create', (req, res) => {
    const { actor } = getRequestActor(req);
    const { pageType, entityName, slug, seoTitle, metaDescription, focusKeyword, bodyContent } =
      req.body || {};
    if (!entityName?.trim()) {
      return res.status(400).json({ ok: false, error: 'Page name is required.' });
    }
    const allowed: SeoPageType[] = ['blog', 'landing', 'static'];
    const safeType: SeoPageType = allowed.includes(pageType) ? pageType : 'landing';
    const cleanSlug = slugifyText(slug || entityName);
    const path = safeType === 'blog' ? `/blog/${cleanSlug}` : `/${cleanSlug}`;
    const pageKey = `${safeType}:${cleanSlug}`;

    const db = readDb();
    const seoState = db.seo_marketing;
    const site = normalizeCanonicalSiteUrl(
      seoState.technicalSeo.primarySiteUrl || seoState.primarySiteUrl
    );
    const now = new Date().toISOString();

    const newRec: SeoPageMetadataRecord = {
      pageKey,
      pageType: safeType,
      entityId: cleanSlug,
      entityName: entityName.trim(),
      slug: cleanSlug,
      path,
      seoTitle: (seoTitle || `${entityName.trim()} | BanglaXpress`).trim(),
      metaDescription: (metaDescription || '').trim(),
      focusKeyword: (focusKeyword || entityName.trim().toLowerCase()).trim(),
      secondaryKeywords: [],
      canonicalUrl: `${site}${path}`,
      ogTitle: (seoTitle || entityName.trim()).trim(),
      ogDescription: (metaDescription || '').trim(),
      ogImage: '',
      robotsIndex: 'index',
      robotsFollow: 'follow',
      h1Heading: entityName.trim(),
      bodyContent: bodyContent || '',
      updatedAt: now,
      updatedBy: actor
    };

    seoState.pagesMetadata = [
      newRec,
      ...seoState.pagesMetadata.filter((p) => p.pageKey !== pageKey)
    ];
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      record: newRec,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // D. AI SEO Writer (Server-side Gemini 4 Hydrogen — preview/edit/approve before publishing)
  app.post('/api/admin/seo-marketing/ai/seo-writer', async (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const allPages = buildUnifiedPagesList(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );

    try {
      const body = req.body || {};
      const result = await runAiSeoWriter({
        pageKey: String(body.pageKey || ''),
        pageType: (body.pageType || 'product') as SeoPageType,
        entityName: String(body.entityName || ''),
        currentTitle: String(body.currentTitle || ''),
        currentDescription: String(body.currentDescription || ''),
        currentBody: String(body.currentBody || ''),
        focusKeyword: String(body.focusKeyword || ''),
        category: body.category ? String(body.category) : undefined,
        priceBDT: typeof body.priceBDT === 'number' ? body.priceBDT : undefined,
        images: Array.isArray(body.images) ? body.images : [],
        existingSlugsAndKeywords: allPages
          .filter((p) => p.pageKey !== body.pageKey)
          .map((p) => ({
            path: p.path,
            focusKeyword: p.focusKeyword,
            title: p.seoTitle
          }))
      });

      appendSeoSyncLog(seoState, {
        provider: 'ai_assistant',
        action: `AI SEO Writer generated draft for "${body.entityName || body.pageKey}"`,
        status: 'success',
        details: `Model: ${result.modelUsed} · Awaiting admin review & approval before publishing.`,
        actor
      });
      writeDb(db);
      return res.json({ ok: true, result });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'AI SEO Writer failed.'
      });
    }
  });

  // E. AEO Entity & Schema Settings
  app.put('/api/admin/seo-marketing/aeo/entity', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const body = req.body as Partial<AeoEntityConfig>;
    seoState.aeoEntity = {
      ...seoState.aeoEntity,
      ...body,
      sameAsUrls: Array.isArray(body.sameAsUrls)
        ? body.sameAsUrls.map((u) => String(u).trim()).filter(Boolean)
        : seoState.aeoEntity.sameAsUrls,
      updatedAt: new Date().toISOString()
    };

    appendSeoSyncLog(seoState, {
      provider: 'seo_audit',
      action: 'Updated AEO Organization, Author & JSON-LD Schema Entity settings',
      status: 'success',
      details: `Entity: ${seoState.aeoEntity.organizationName}`,
      actor
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // F. AEO Page FAQs & Direct-Answer Record
  app.put('/api/admin/seo-marketing/aeo/page', (req, res) => {
    const { actor } = getRequestActor(req);
    const body = req.body as Partial<AeoPageRecord>;
    if (!body?.pageKey) {
      return res.status(400).json({ ok: false, error: 'pageKey is required.' });
    }

    const db = readDb();
    const seoState = db.seo_marketing;
    const now = new Date().toISOString();
    const rec: AeoPageRecord = {
      pageKey: String(body.pageKey),
      pageType: (body.pageType || 'product') as SeoPageType,
      entityName: String(body.entityName || ''),
      path: String(body.path || '/'),
      directAnswerSummary: String(body.directAnswerSummary || '').trim(),
      targetQuestions: Array.isArray(body.targetQuestions)
        ? body.targetQuestions.map((q) => String(q).trim()).filter(Boolean)
        : [],
      faqs: Array.isArray(body.faqs)
        ? body.faqs.map((f, idx) => ({
            id: f.id || `faq-${Date.now()}-${idx}`,
            question: String(f.question || '').trim(),
            answer: String(f.answer || '').trim(),
            intent: f.intent || 'informational',
            approved: f.approved !== false
          }))
        : [],
      schemaTypes: Array.isArray(body.schemaTypes)
        ? body.schemaTypes
        : ['Product', 'BreadcrumbList', 'FAQPage'],
      customJsonLd: typeof body.customJsonLd === 'string' ? body.customJsonLd : undefined,
      updatedAt: now
    };

    const idx = seoState.aeoPages.findIndex((p) => p.pageKey === rec.pageKey);
    if (idx >= 0) seoState.aeoPages[idx] = rec;
    else seoState.aeoPages.unshift(rec);

    appendSeoSyncLog(seoState, {
      provider: 'seo_audit',
      action: `Saved AEO structured answers & ${rec.faqs.length} FAQ(s) for "${rec.entityName}"`,
      status: 'success',
      details: `Schemas: ${rec.schemaTypes.join(', ')}`,
      actor
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      record: rec,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // G. Technical SEO Save (with Critical File Protection, Loop Detection & Backup Snapshot)
  app.put('/api/admin/seo-marketing/technical', (req, res) => {
    const { actor, role } = getRequestActor(req);
    const body = req.body || {};
    const db = readDb();
    const seoState = db.seo_marketing;
    const prev = seoState.technicalSeo;

    const nextRobots = typeof body.robotsTxt === 'string' ? body.robotsTxt : prev.robotsTxt;
    const robotsSafety = validateRobotsTxtSafety(nextRobots);
    if (!robotsSafety.safe && !body.confirmCriticalRobotsChange) {
      return res.status(409).json({
        ok: false,
        requiresConfirmation: true,
        warnings: robotsSafety.warnings,
        error: robotsSafety.warnings[0]
      });
    }

    const nextRedirects: RedirectRuleRecord[] = Array.isArray(body.redirects)
      ? body.redirects
      : prev.redirects;
    const redirectCheck = validateRedirectRules(nextRedirects);
    if (!redirectCheck.valid) {
      return res.status(400).json({ ok: false, error: redirectCheck.error });
    }

    const now = new Date().toISOString();
    // Automatically store backup snapshot before mutating
    seoState.technicalBackups.unshift({
      id: `tech-bak-${Date.now()}`,
      createdAt: now,
      createdBy: actor,
      reason: String(body.changeReason || 'Technical SEO configuration update'),
      robotsTxt: prev.robotsTxt,
      sitemapEnabled: prev.sitemapEnabled,
      redirects: JSON.parse(JSON.stringify(prev.redirects))
    });
    if (seoState.technicalBackups.length > 25) {
      seoState.technicalBackups = seoState.technicalBackups.slice(0, 25);
    }

    const nextSiteUrl = normalizeCanonicalSiteUrl(
      typeof body.primarySiteUrl === 'string' && body.primarySiteUrl.trim()
        ? body.primarySiteUrl.trim()
        : prev.primarySiteUrl
    );

    seoState.primarySiteUrl = nextSiteUrl;
    seoState.technicalSeo = {
      ...prev,
      primarySiteUrl: nextSiteUrl,
      robotsTxt: nextRobots,
      sitemapEnabled:
        typeof body.sitemapEnabled === 'boolean' ? body.sitemapEnabled : prev.sitemapEnabled,
      sitemapIncludeProducts:
        typeof body.sitemapIncludeProducts === 'boolean'
          ? body.sitemapIncludeProducts
          : prev.sitemapIncludeProducts,
      sitemapIncludeCategories:
        typeof body.sitemapIncludeCategories === 'boolean'
          ? body.sitemapIncludeCategories
          : prev.sitemapIncludeCategories,
      sitemapIncludeCollections:
        typeof body.sitemapIncludeCollections === 'boolean'
          ? body.sitemapIncludeCollections
          : prev.sitemapIncludeCollections,
      sitemapIncludeStaticPages:
        typeof body.sitemapIncludeStaticPages === 'boolean'
          ? body.sitemapIncludeStaticPages
          : prev.sitemapIncludeStaticPages,
      sitemapChangeFreq: body.sitemapChangeFreq || prev.sitemapChangeFreq,
      sitemapUseIndex:
        typeof body.sitemapUseIndex === 'boolean'
          ? body.sitemapUseIndex
          : prev.sitemapUseIndex,
      sitemapMaxUrlsPerFile:
        typeof body.sitemapMaxUrlsPerFile === 'number' &&
        Number.isFinite(body.sitemapMaxUrlsPerFile) &&
        body.sitemapMaxUrlsPerFile >= 10 &&
        body.sitemapMaxUrlsPerFile <= 50000
          ? Math.floor(body.sitemapMaxUrlsPerFile)
          : prev.sitemapMaxUrlsPerFile,
      enforceTrailingSlash:
        typeof body.enforceTrailingSlash === 'boolean'
          ? body.enforceTrailingSlash
          : prev.enforceTrailingSlash,
      enforceLowercaseUrls:
        typeof body.enforceLowercaseUrls === 'boolean'
          ? body.enforceLowercaseUrls
          : prev.enforceLowercaseUrls,
      defaultCanonicalEnforced:
        typeof body.defaultCanonicalEnforced === 'boolean'
          ? body.defaultCanonicalEnforced
          : prev.defaultCanonicalEnforced,
      redirects: nextRedirects,
      updatedAt: now,
      updatedBy: actor
    };

    invalidateSitemapCache();
    appendSeoSyncLog(seoState, {
      provider: 'technical_seo',
      action: 'Published Technical SEO configuration (with automatic rollback snapshot)',
      status: robotsSafety.warnings.length > 0 ? 'warning' : 'success',
      details: `Sitemap: ${seoState.technicalSeo.sitemapEnabled ? 'Enabled' : 'Disabled'} · Active Redirects: ${nextRedirects.filter((r) => r.enabled).length}`,
      actor
    });
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated Technical SEO (robots.txt, sitemap, redirects)',
      category: 'security',
      status: 'success',
      details: `Backup snapshot saved (${seoState.technicalBackups[0].id})`
    });
    writeDb(db);

    return res.json({
      ok: true,
      warnings: robotsSafety.warnings,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // G2. Rollback Technical SEO snapshot
  app.post('/api/admin/seo-marketing/technical/rollback/:backupId', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const backup = seoState.technicalBackups.find((b) => b.id === req.params.backupId);
    if (!backup) {
      return res.status(404).json({ ok: false, error: 'Backup snapshot not found.' });
    }
    const now = new Date().toISOString();
    seoState.technicalSeo = {
      ...seoState.technicalSeo,
      robotsTxt: backup.robotsTxt,
      sitemapEnabled: backup.sitemapEnabled,
      redirects: JSON.parse(JSON.stringify(backup.redirects)),
      updatedAt: now,
      updatedBy: `${actor} (Rollback)`
    };
    invalidateSitemapCache();
    appendSeoSyncLog(seoState, {
      provider: 'technical_seo',
      action: `Rolled back Technical SEO to snapshot ${backup.id}`,
      status: 'success',
      details: `Restored robots.txt and ${backup.redirects.length} redirect rule(s).`,
      actor
    });
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(
        seoState,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // G3. Resolve or Remove 404 Log Entry
  app.delete('/api/admin/seo-marketing/technical/404/:id', (req, res) => {
    const db = readDb();
    db.seo_marketing.technicalSeo.notFoundLogs =
      db.seo_marketing.technicalSeo.notFoundLogs.filter((l) => l.id !== req.params.id);
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(
        db.seo_marketing,
        db.custom_products || [],
        db.collections || [],
        db.cms?.pages || []
      )
    });
  });

  // H. Live Website Speed Analysis (Google PageSpeed Insights v5 Mobile + Desktop)
  app.get('/api/admin/seo-marketing/performance-overview', async (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const homepageUrl = String(
      req.query.url || seoState.technicalSeo.primarySiteUrl || 'https://banglaxpress.store'
    ).trim();
    const forceRefresh = req.query.refresh === 'true';

    // Reuse persisted valid snapshot if not forced and < 10 minutes old for the same URL
    const existing = seoState.latestPageSpeed;
    const isFreshSnapshot =
      existing &&
      !existing.error &&
      (existing.mobile || existing.desktop) &&
      existing.urlAnalyzed.replace(/\/+$/, '') === homepageUrl.replace(/\/+$/, '') &&
      Date.now() - new Date(existing.fetchedAt).getTime() < 10 * 60 * 1000;

    if (!forceRefresh && isFreshSnapshot) {
      return res.json({
        ok: true,
        cached: true,
        report: existing,
        data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
      });
    }

    const report = await runLivePageSpeedInsights(homepageUrl, seoState, forceRefresh);
    if (!report.mobile && !report.desktop && existing && (existing.mobile || existing.desktop)) {
      seoState.latestPageSpeed = {
        ...existing,
        error: report.error
      };
    } else {
      seoState.latestPageSpeed = report;
    }

    const psiInt = seoState.integrations.find((i) => i.provider === 'pagespeed');
    if (psiInt && !report.error && !report.isDemo) {
      psiInt.lastSyncedAt = report.fetchedAt;
      psiInt.lastError = null;
    }

    appendSeoSyncLog(seoState, {
      provider: 'pagespeed',
      action: report.isDemo
        ? `Performance Overview Demo CWV preview for ${report.urlAnalyzed}`
        : `Performance Overview CWV scan for ${report.urlAnalyzed}`,
      status: report.error ? 'error' : 'success',
      details: report.error
        ? report.error
        : `${report.isDemo ? '[Demo] ' : ''}Mobile: ${report.mobile?.performanceScore ?? 'N/A'}/100 · Desktop: ${report.desktop?.performanceScore ?? 'N/A'}/100`,
      actor
    });
    writeDb(db);

    return res.json({
      ok: !report.error,
      cached: false,
      report: seoState.latestPageSpeed,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  app.post('/api/admin/seo-marketing/speed/analyze', async (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const targetUrl = String(
      req.body?.url || seoState.technicalSeo.primarySiteUrl || 'https://banglaxpress.store'
    ).trim();
    const bypassCache = Boolean(req.body?.bypassCache);

    const existing = seoState.latestPageSpeed;
    const report = await runLivePageSpeedInsights(targetUrl, seoState, bypassCache);
    if (!report.mobile && !report.desktop && existing && (existing.mobile || existing.desktop)) {
      seoState.latestPageSpeed = {
        ...existing,
        error: report.error
      };
    } else {
      seoState.latestPageSpeed = report;
    }

    const psiInt = seoState.integrations.find((i) => i.provider === 'pagespeed');
    if (psiInt && !report.error && !report.isDemo) {
      psiInt.lastSyncedAt = report.fetchedAt;
      psiInt.lastError = null;
    }

    appendSeoSyncLog(seoState, {
      provider: 'pagespeed',
      action: report.isDemo
        ? `PageSpeed Demo CWV preview for ${report.urlAnalyzed}`
        : `PageSpeed Insights scan for ${report.urlAnalyzed}`,
      status: report.error ? 'error' : 'success',
      details: report.error
        ? report.error
        : `${report.isDemo ? '[Demo] ' : ''}Mobile: ${report.mobile?.performanceScore ?? 'N/A'}/100 · Desktop: ${report.desktop?.performanceScore ?? 'N/A'}/100`,
      actor
    });
    writeDb(db);

    return res.json({
      ok: !report.error,
      report: seoState.latestPageSpeed,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // H2. Save Speed Optimization Config (with Backup Snapshot)
  app.put('/api/admin/seo-marketing/speed/config', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const prev = seoState.speedConfig;
    const now = new Date().toISOString();

    const { updatedAt: _u1, updatedBy: _u2, ...prevSnap } = prev;
    seoState.speedBackups.unshift({
      id: `spd-bak-${Date.now()}`,
      createdAt: now,
      createdBy: actor,
      reason: String(req.body?.changeReason || 'Speed Optimizer configuration update'),
      config: JSON.parse(JSON.stringify(prevSnap))
    });
    if (seoState.speedBackups.length > 20) {
      seoState.speedBackups = seoState.speedBackups.slice(0, 20);
    }

    const nextCfg = req.body?.config as Partial<SpeedOptimizationConfig>;
    seoState.speedConfig = {
      ...prev,
      ...(nextCfg || {}),
      updatedAt: now,
      updatedBy: actor
    };

    appendSeoSyncLog(seoState, {
      provider: 'speed_optimizer',
      action: 'Applied Speed Optimization configuration (with rollback snapshot)',
      status: 'success',
      details: `Lazy Load: ${seoState.speedConfig.enableLazyLoadingImages ? 'On' : 'Off'} · Cache TTL: ${seoState.speedConfig.staticAssetCacheMaxAgeSeconds}s · CDN: ${seoState.speedConfig.cdnEnabled ? 'On' : 'Off'}`,
      actor
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // H3. Rollback Speed Optimization Config
  app.post('/api/admin/seo-marketing/speed/rollback/:backupId', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const backup = seoState.speedBackups.find((b) => b.id === req.params.backupId);
    if (!backup) {
      return res.status(404).json({ ok: false, error: 'Speed backup snapshot not found.' });
    }
    seoState.speedConfig = {
      ...JSON.parse(JSON.stringify(backup.config)),
      updatedAt: new Date().toISOString(),
      updatedBy: `${actor} (Rollback)`
    };
    appendSeoSyncLog(seoState, {
      provider: 'speed_optimizer',
      action: `Rolled back Speed Optimizer settings to ${backup.id}`,
      status: 'success',
      details: backup.reason,
      actor
    });
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // I. Integrations Management (Encrypted Server-Side Credential Vault)
  app.get('/api/admin/seo-marketing/integrations/google/oauth-url', (req, res) => {
    const provider = (String(req.query.provider || 'gsc') === 'ga4'
      ? 'ga4'
      : 'gsc') as IntegrationProviderId;
    const db = readDb();
    const cred = db.seo_marketing.integrations.find((i) => i.provider === provider);
    const clientId =
      (cred?.encryptedClientId ? decryptSecret(cred.encryptedClientId) : '') ||
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      '';
    if (!clientId) {
      return res.status(400).json({
        ok: false,
        error:
          'Save your Google OAuth 2.0 Client ID and Client Secret in Integration Settings first (or configure GOOGLE_OAUTH_CLIENT_ID in server environment).'
      });
    }
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
    const redirectUri = `${proto}://${req.headers.host}/api/oauth/google/callback`;
    const scope =
      provider === 'ga4'
        ? 'https://www.googleapis.com/auth/analytics.readonly'
        : 'https://www.googleapis.com/auth/webmasters.readonly';

    const url =
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope,
        access_type: 'offline',
        prompt: 'consent',
        state: provider
      }).toString();

    return res.json({ ok: true, oauthUrl: url, redirectUri });
  });

  app.post('/api/admin/seo-marketing/integrations/:provider/connect', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to modify API integrations.`
      });
    }

    const provider = req.params.provider as IntegrationProviderId;
    const db = readDb();
    const seoState = db.seo_marketing;
    const cred = seoState.integrations.find((i) => i.provider === provider);
    if (!cred) return res.status(404).json({ ok: false, error: 'Unknown integration provider.' });

    const {
      propertyOrAccountId,
      siteUrl,
      accessToken,
      refreshToken,
      apiKey,
      clientId,
      clientSecret
    } = req.body || {};

    const now = new Date().toISOString();
    if (typeof propertyOrAccountId === 'string') {
      cred.propertyOrAccountId = propertyOrAccountId.trim();
    }
    if (typeof siteUrl === 'string' && siteUrl.trim()) {
      cred.siteUrl = siteUrl.trim();
    }
    if (typeof accessToken === 'string' && accessToken.trim()) {
      cred.encryptedAccessToken = encryptSecret(accessToken.trim());
    }
    if (typeof refreshToken === 'string' && refreshToken.trim()) {
      cred.encryptedRefreshToken = encryptSecret(refreshToken.trim());
    }
    if (typeof apiKey === 'string' && apiKey.trim()) {
      cred.encryptedApiKey = encryptSecret(apiKey.trim());
    }
    if (typeof clientId === 'string' && clientId.trim()) {
      cred.encryptedClientId = encryptSecret(clientId.trim());
    }
    if (typeof clientSecret === 'string' && clientSecret.trim()) {
      cred.encryptedClientSecret = encryptSecret(clientSecret.trim());
    }

    // Sync meta_pixel credentials if connected via Integrations drawer
    if (provider === 'meta_pixel') {
      if (cred.propertyOrAccountId) {
        seoState.metaPixel.pixelId = cred.propertyOrAccountId;
        seoState.metaPixel.enabled = true;
      }
      if (typeof accessToken === 'string' && accessToken.trim()) {
        seoState.encryptedMetaCapiToken = encryptSecret(accessToken.trim());
        seoState.metaPixel.capiEnabled = true;
      }
    }

    const hasCreds =
      provider === 'pagespeed'
        ? Boolean(cred.encryptedApiKey)
        : provider === 'meta_pixel'
        ? Boolean(cred.propertyOrAccountId)
        : Boolean(cred.encryptedAccessToken || cred.encryptedRefreshToken);

    cred.connected = hasCreds;
    cred.status = hasCreds ? 'connected' : 'not_connected';
    cred.lastError = null;
    cred.updatedAt = now;
    cred.updatedBy = actor;

    clearProviderCache(provider);
    appendSeoSyncLog(seoState, {
      provider,
      action: `Saved encrypted credentials for ${cred.accountLabel}`,
      status: 'success',
      details: hasCreds
        ? 'Credentials encrypted with AES-256-GCM on server.'
        : 'Saved configuration fields (awaiting token/key to activate).',
      actor
    });
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated ${cred.accountLabel} credentials`,
      category: 'security',
      status: 'success',
      details: 'Secrets encrypted server-side.'
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  app.post('/api/admin/seo-marketing/integrations/:provider/disconnect', (req, res) => {
    const { actor, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const provider = req.params.provider as IntegrationProviderId;
    const db = readDb();
    const seoState = db.seo_marketing;
    const cred = seoState.integrations.find((i) => i.provider === provider);
    if (!cred) return res.status(404).json({ ok: false, error: 'Unknown provider.' });

    cred.encryptedAccessToken = '';
    cred.encryptedRefreshToken = '';
    cred.encryptedApiKey = '';
    cred.connected = false;
    cred.status = 'not_connected';
    cred.lastError = null;
    cred.updatedAt = new Date().toISOString();
    cred.updatedBy = actor;

    if (provider === 'meta_pixel') {
      seoState.encryptedMetaCapiToken = '';
      seoState.metaPixel.capiEnabled = false;
    }

    clearProviderCache(provider);
    appendSeoSyncLog(seoState, {
      provider,
      action: `Disconnected ${cred.accountLabel}`,
      status: 'warning',
      details: 'Stored OAuth tokens and API keys removed from encrypted vault.',
      actor
    });
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  app.post('/api/admin/seo-marketing/integrations/:provider/test', async (req, res) => {
    const { actor } = getRequestActor(req);
    const provider = req.params.provider as IntegrationProviderId;
    const db = readDb();
    const seoState = db.seo_marketing;
    const cred = seoState.integrations.find((i) => i.provider === provider);
    if (!cred) return res.status(404).json({ ok: false, error: 'Unknown provider.' });

    const now = new Date().toISOString();
    const testRange: DateRangeSelection = {
      preset: '7d',
      startDate: new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10),
      endDate: now.slice(0, 10)
    };

    let testOk = false;
    let message = '';

    if (provider === 'gsc') {
      const r = await fetchRealGscReport(seoState, testRange, true);
      testOk = r.connected && !r.error;
      message = !r.connected
        ? 'Google Search Console is Not Connected. Save an OAuth Access Token or complete OAuth 2.0.'
        : r.error
        ? r.error
        : `Connected to ${r.siteUrl} (${r.summary?.totalClicks ?? 0} clicks in last 7 days).`;
    } else if (provider === 'ga4') {
      const r = await fetchRealGa4Report(seoState, testRange, true);
      testOk = r.connected && !r.error;
      message = !r.connected
        ? 'GA4 is Not Connected. Save a GA4 Property ID and OAuth Access Token.'
        : r.error
        ? r.error
        : `Connected to GA4 Property ${r.propertyId} (${r.summary?.sessions ?? 0} sessions in last 7 days).`;
    } else if (provider === 'meta_ads') {
      const r = await fetchRealMetaAdsReport(seoState, testRange, true);
      testOk = r.connected && !r.error;
      message = !r.connected
        ? 'Meta Marketing API is Not Connected. Save your Ad Account ID and System User Access Token.'
        : r.error
        ? r.error
        : `Connected to Ad Account act_${r.adAccountId} (${r.campaigns?.length ?? 0} campaigns returned).`;
    } else if (provider === 'pagespeed') {
      const r = await runLivePageSpeedInsights(
        seoState.technicalSeo.primarySiteUrl || 'https://banglaxpress.store',
        seoState,
        true
      );
      testOk = !r.error;
      message = r.error
        ? r.error
        : `PageSpeed API v5 responded (Mobile: ${r.mobile?.performanceScore ?? 'N/A'}, Desktop: ${r.desktop?.performanceScore ?? 'N/A'}).`;
    } else if (provider === 'meta_pixel') {
      const clientIp =
        String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
          .split(',')[0]
          .trim() || '103.100.1.1';
      const userAgent =
        String(req.headers['user-agent'] || '').trim() || 'BanglaXpress-Diagnostics/1.0';
      const ev = await processMetaCapiEvent(seoState, {
        eventName: 'PageView',
        eventId: `bx_test_${Date.now()}`,
        browserFired: false,
        consentGranted: true,
        pageUrl: seoState.technicalSeo.primarySiteUrl,
        userData: {
          email: 'diagnostic@banglaxpress.store',
          phone: '8801700000000',
          city: 'Dhaka',
          country: 'bd',
          clientIp,
          userAgent
        },
        isTestEvent: true
      });
      testOk = ev.serverStatus === 'sent';
      message = testOk
        ? `Meta CAPI test event accepted by Graph API (HTTP ${ev.httpStatus}).`
        : ev.errorMessage || 'Meta CAPI test event was not delivered.';
    }

    cred.lastTestedAt = now;
    cred.lastError = testOk ? null : message;
    if (testOk) {
      cred.connected = true;
      cred.status = 'connected';
    }
    appendSeoSyncLog(seoState, {
      provider,
      action: `Connection test for ${cred.accountLabel}`,
      status: testOk ? 'success' : 'error',
      details: message,
      actor
    });
    writeDb(db);

    return res.json({
      ok: testOk,
      message,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // J. Live Google Search Console Report
  app.get('/api/admin/seo-marketing/gsc/report', async (req, res) => {
    const db = readDb();
    const range = parseDateRangeQuery(req);
    const bypass = req.query.refresh === 'true';
    const report = await fetchRealGscReport(db.seo_marketing, range, bypass);
    writeDb(db);
    return res.json({ ok: !report.error, report });
  });

  // K. Live Google Analytics 4 Report
  app.get('/api/admin/seo-marketing/ga4/report', async (req, res) => {
    const db = readDb();
    const range = parseDateRangeQuery(req);
    const bypass = req.query.refresh === 'true';
    const report = await fetchRealGa4Report(db.seo_marketing, range, bypass);
    writeDb(db);
    return res.json({ ok: !report.error, report });
  });

  // L. Live Meta Marketing API (Ads) Report
  app.get('/api/admin/seo-marketing/meta-ads/report', async (req, res) => {
    const db = readDb();
    const range = parseDateRangeQuery(req);
    const bypass = req.query.refresh === 'true';
    const report = await fetchRealMetaAdsReport(db.seo_marketing, range, bypass);
    writeDb(db);
    return res.json({ ok: !report.error, report });
  });

  // M. Meta Pixel & Conversions API Configuration + Test Event
  app.put('/api/admin/seo-marketing/meta-pixel/config', (req, res) => {
    const { actor, role } = getRequestActor(req);
    const body = req.body || {};
    const db = readDb();
    const seoState = db.seo_marketing;
    const now = new Date().toISOString();

    const nextPixelId =
      typeof body.pixelId === 'string' ? body.pixelId.trim() : seoState.metaPixel.pixelId;
    const nextPageId =
      typeof body.pageId === 'string' ? body.pageId.trim() : (seoState.metaPixel.pageId || '');

    if (nextPixelId && !/^\d{5,30}$/.test(nextPixelId)) {
      return res.status(400).json({ ok: false, error: 'Meta Pixel ID must be numeric (5–30 digits).' });
    }
    if (nextPageId && !/^\d{5,30}$/.test(nextPageId)) {
      return res.status(400).json({ ok: false, error: 'Facebook Page ID must be numeric (5–30 digits).' });
    }

    if (typeof body.capiAccessToken === 'string' && body.capiAccessToken.trim()) {
      seoState.encryptedMetaCapiToken = encryptSecret(body.capiAccessToken.trim());
    }
    if (body.clearCapiAccessToken === true) {
      seoState.encryptedMetaCapiToken = '';
    }

    seoState.metaPixel = {
      ...seoState.metaPixel,
      pixelId: nextPixelId,
      pageId: nextPageId,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : seoState.metaPixel.enabled,
      capiEnabled:
        typeof body.capiEnabled === 'boolean' ? body.capiEnabled : seoState.metaPixel.capiEnabled,
      testEventCode:
        typeof body.testEventCode === 'string'
          ? body.testEventCode.trim()
          : seoState.metaPixel.testEventCode,
      requireUserConsent:
        typeof body.requireUserConsent === 'boolean'
          ? body.requireUserConsent
          : seoState.metaPixel.requireUserConsent,
      consentBannerText:
        typeof body.consentBannerText === 'string'
          ? body.consentBannerText.trim()
          : seoState.metaPixel.consentBannerText,
      enabledEvents: body.enabledEvents
        ? { ...seoState.metaPixel.enabledEvents, ...body.enabledEvents }
        : seoState.metaPixel.enabledEvents,
      deduplicationEnabled:
        typeof body.deduplicationEnabled === 'boolean'
          ? body.deduplicationEnabled
          : seoState.metaPixel.deduplicationEnabled,
      orderPurchaseDedupEnabled:
        typeof body.orderPurchaseDedupEnabled === 'boolean'
          ? body.orderPurchaseDedupEnabled
          : seoState.metaPixel.orderPurchaseDedupEnabled,
      updatedAt: now,
      updatedBy: actor
    };

    // Keep integration row and installed_apps in sync
    const mpInt = seoState.integrations.find((i) => i.provider === 'meta_pixel');
    if (mpInt) {
      mpInt.propertyOrAccountId = seoState.metaPixel.pixelId;
      mpInt.encryptedAccessToken = seoState.encryptedMetaCapiToken || '';
      mpInt.connected = Boolean(seoState.metaPixel.pixelId);
      mpInt.status = seoState.metaPixel.pixelId ? 'connected' : 'not_connected';
      mpInt.updatedAt = now;
      mpInt.updatedBy = actor;
    }
    const appMp = (db.installed_apps || []).find((a) => a.id === 'app-meta-pixel');
    if (appMp) {
      appMp.connected = Boolean(seoState.metaPixel.pixelId);
      const pidField = appMp.fields?.find((f) => f.key === 'pixelId');
      if (pidField) pidField.value = seoState.metaPixel.pixelId;
      const capiField = appMp.fields?.find((f) => f.key === 'capiToken');
      if (capiField) {
        capiField.value = '';
        capiField.encryptedValue = seoState.encryptedMetaCapiToken || '';
      }
    }

    appendSeoSyncLog(seoState, {
      provider: 'meta_pixel',
      action: `Updated Meta Pixel & CAPI settings (Pixel ID: ${seoState.metaPixel.pixelId || 'Not Set'})`,
      status: 'success',
      details: `Browser Pixel: ${seoState.metaPixel.enabled ? 'On' : 'Off'} · Server CAPI: ${seoState.metaPixel.capiEnabled ? 'On' : 'Off'} · Dedup: ${seoState.metaPixel.deduplicationEnabled ? 'On' : 'Off'}`,
      actor
    });
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: 'Updated Meta Pixel & Conversions API configuration',
      category: 'security',
      status: 'success',
      details: `Pixel ID: ${seoState.metaPixel.pixelId || 'Unset'}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  app.post('/api/admin/seo-marketing/meta-pixel/test-event', async (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const eventName = (req.body?.eventName || 'ViewContent') as MetaStandardEventName;
    const log = await processMetaCapiEvent(seoState, {
      eventName,
      eventId: `bx_test_${Date.now()}`,
      browserFired: false,
      consentGranted: true,
      pageUrl: seoState.technicalSeo.primarySiteUrl,
      valueBDT: eventName === 'Purchase' ? 1490 : 990,
      currency: 'BDT',
      contentIds: ['test-sku-001'],
      contentName: 'BanglaXpress Diagnostic Test Event',
      userData: {
        email: 'diagnostic@banglaxpress.store',
        phone: '8801700000000',
        city: 'Dhaka',
        country: 'bd',
        clientIp: '103.100.1.1',
        userAgent: String(req.headers['user-agent'] || 'BanglaXpress-Diagnostics/1.0')
      },
      isTestEvent: true
    });

    appendSeoSyncLog(seoState, {
      provider: 'meta_pixel',
      action: `Dispatched test Meta CAPI event (${eventName})`,
      status: log.serverStatus === 'sent' ? 'success' : 'warning',
      details: log.errorMessage || `HTTP ${log.httpStatus} · Event ID: ${log.eventId}`,
      actor
    });
    writeDb(db);

    return res.json({
      ok: log.serverStatus === 'sent',
      eventLog: log,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // N. AI Performance Recommendations (Server-side Gemini 4 Hydrogen — strictly grounded in real data)
  app.post('/api/admin/seo-marketing/ai/recommendations', async (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const bootstrap = buildSeoMarketingBootstrap(
      seoState,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );

    const storeMetrics = req.body?.storeMetrics || {
      totalProducts: (db.custom_products || []).length,
      outOfStockProducts: (db.custom_products || []).filter((p) => !p.inStock || p.stockCount <= 0)
        .length,
      totalOrders: 0,
      totalRevenueBDT: 0
    };

    try {
      const recommendations = await runAiPerformanceRecommendations({
        primarySiteUrl: bootstrap.primarySiteUrl,
        seoAudit: bootstrap.seoAudit,
        aeoAudit: bootstrap.aeoAudit,
        latestPageSpeed: bootstrap.latestPageSpeed,
        metaPixel: bootstrap.metaPixel,
        integrations: bootstrap.integrations,
        storeMetrics,
        connectedGa4Summary: req.body?.connectedGa4Summary || null,
        connectedGscSummary: req.body?.connectedGscSummary || null,
        connectedMetaAdsSummary: req.body?.connectedMetaAdsSummary || null
      });

      seoState.aiRecommendations = recommendations;
      appendSeoSyncLog(seoState, {
        provider: 'ai_assistant',
        action: `Generated ${recommendations.length} prioritized AI performance recommendations`,
        status: 'success',
        details: 'Grounded in real store audit, orders, speed, and connected integrations.',
        actor
      });
      writeDb(db);

      return res.json({
        ok: true,
        recommendations,
        data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
      });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'Unable to generate AI recommendations.'
      });
    }
  });

  app.put('/api/admin/seo-marketing/ai/recommendations/:id/status', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    const rec = seoState.aiRecommendations.find((r) => r.id === req.params.id);
    if (!rec) return res.status(404).json({ ok: false, error: 'Recommendation not found.' });

    const nextStatus =
      req.body?.status === 'approved'
        ? 'approved'
        : req.body?.status === 'dismissed'
        ? 'dismissed'
        : 'pending_review';
    rec.status = nextStatus;
    if (nextStatus === 'approved') {
      rec.appliedAt = new Date().toISOString();
    }

    appendSeoSyncLog(seoState, {
      provider: 'ai_assistant',
      action: `Marked AI recommendation "${rec.title.slice(0, 60)}" as ${nextStatus}`,
      status: 'success',
      details: `Category: ${rec.category} · Priority: ${rec.priority}`,
      actor
    });
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // O. Reports Schedule & Alert Rules
  app.put('/api/admin/seo-marketing/reports-alerts', (req, res) => {
    const { actor } = getRequestActor(req);
    const db = readDb();
    const seoState = db.seo_marketing;
    if (req.body?.reportSchedule) {
      seoState.reportSchedule = {
        ...seoState.reportSchedule,
        ...req.body.reportSchedule
      };
    }
    if (Array.isArray(req.body?.alertRules)) {
      seoState.alertRules = req.body.alertRules;
    }
    appendSeoSyncLog(seoState, {
      provider: 'seo_audit',
      action: 'Updated automated report schedule & alert rules',
      status: 'success',
      details: `Recipient: ${seoState.reportSchedule.recipientEmail}`,
      actor
    });
    writeDb(db);
    return res.json({
      ok: true,
      data: buildSeoMarketingBootstrap(seoState, db.custom_products || [], db.collections || [], db.cms?.pages || [])
    });
  });

  // P. Real CSV Export for SEO / AEO / Technical Audit Reports
  app.get('/api/admin/seo-marketing/reports/export', (req, res) => {
    const type = String(req.query.type || 'seo_audit');
    const db = readDb();
    const bootstrap = buildSeoMarketingBootstrap(
      db.seo_marketing,
      db.custom_products || [],
      db.collections || [],
      db.cms?.pages || []
    );

    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    let csv = '';
    if (type === 'aeo_audit') {
      csv = [
        ['Page Type', 'Page Name', 'Path', 'AEO Score', 'FAQ Count', 'Direct Answer', 'Entity Schema', 'Issues'].join(','),
        ...bootstrap.aeoAudit.pages.map((p) =>
          [
            p.pageType,
            p.entityName,
            p.path,
            p.aeoScore,
            p.faqCount,
            p.hasDirectAnswer ? 'Yes' : 'No',
            p.hasEntitySchema ? 'Yes' : 'No',
            p.issues.join(' | ')
          ]
            .map(esc)
            .join(',')
        )
      ].join('\n');
    } else {
      csv = [
        [
          'Page Type',
          'Page Name',
          'Path',
          'SEO Score',
          'Indexable',
          'Title Length',
          'Meta Desc Length',
          'Word Count',
          'Missing Image Alts',
          'Issues'
        ].join(','),
        ...bootstrap.seoAudit.pages.map((p) =>
          [
            p.pageType,
            p.entityName,
            p.path,
            p.score,
            p.indexable ? 'index' : 'noindex',
            p.titleLength,
            p.metaDescriptionLength,
            p.wordCount,
            p.missingAltCount,
            p.issues.map((i) => `[${i.severity}] ${i.message}`).join(' | ')
          ]
            .map(esc)
            .join(',')
        )
      ].join('\n');
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="banglaxpress-${type}-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    return res.send(csv);
  });
}
