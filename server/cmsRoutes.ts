import express, { type Express, type Request } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import type {
  CmsContactInquiryStatus,
  CmsContactSubmission,
  CmsDatabaseState,
  CmsHeroBanner,
  CmsMediaAsset,
  CmsNavigationLink,
  CmsPageRecord,
  CmsPageStatus,
  CmsPromotionItem,
  CmsRoleCapabilities
} from '../src/types/cms.ts';
import type { AdminRole, RolePermissions } from '../src/types/dropship.ts';
import { appendAuditLog, getDbVersion, readDb, writeDb } from './db.ts';
import { resolveAdminSession } from './adminAuth.ts';
import {
  appendCmsLog,
  buildCmsAdminBootstrap,
  buildCmsPublicPayload,
  ensureCmsMediaFolders,
  findMediaAssetUsage,
  getCmsUploadsDir,
  normalizeMediaFolderSlug,
  normalizeMediaUrlForMatch,
  normalizeSlug,
  resolveCmsRoleCapabilities,
  sanitizeCmsHtml,
  saveUploadedCmsFile,
  syncCmsPagesToSeoMetadata,
  validateNavigationLinks
} from './cmsService.ts';
import { invalidateSitemapCache } from './seoMarketingService.ts';
import {
  CONTACT_RECIPIENT_EMAIL,
  CONTACT_WEBSITE_URL,
  deliverContactSubmissionEmail,
  generateSubmissionId,
  getEmailTransportStatus,
  isValidEmailAddress,
  isValidPhoneNumber,
  sanitizePlainText,
  sendAdminReplyEmail,
  stripHeaderInjection
} from './contactEmailService.ts';

type GetActorFn = (req: Request) => { actor: string; role: AdminRole; permissions: RolePermissions };

// In-memory IP rate limit maps & duplicate submission guard for contact form spam protection
const contactRateLimitMap = new Map<string, number[]>();
const contactDuplicateHashMap = new Map<string, { submissionId: string; timestamp: number }>();
const contactIdempotencyMap = new Map<string, { submissionId: string; timestamp: number }>();

export function registerCmsRoutes(app: Express, getRequestActor: GetActorFn) {
  // Serve uploaded CMS assets securely under both /api/cms-media (bypasses cPanel/LiteSpeed SPA rewrites) and /cms-media
  const cmsUploadsDir = getCmsUploadsDir();
  const cmsStaticOptions = { maxAge: '7d', dotfiles: 'deny' as const };
  app.use('/api/cms-media', express.static(cmsUploadsDir, cmsStaticOptions));
  app.use('/cms-media', express.static(cmsUploadsDir, cmsStaticOptions));

  const handleMissingCmsMedia = (req: Request, res: express.Response) => {
    const rawName = String(req.params.filename || '').split('?')[0];
    if (rawName && !rawName.includes('..') && !rawName.includes('/')) {
      const candidates = [
        rawName.startsWith('prod-prod-') ? rawName.replace(/^prod-prod-/, 'prod-') : `prod-${rawName}`,
        decodeURIComponent(rawName)
      ];
      for (const candidate of candidates) {
        if (!candidate || candidate.includes('..') || candidate.includes('/')) continue;
        const full = path.join(cmsUploadsDir, candidate);
        if (fs.existsSync(full)) {
          res.setHeader('Cache-Control', 'public, max-age=604800');
          return res.sendFile(full);
        }
      }
    }
    return res.status(404).type('text/plain').send('CMS media file not found');
  };
  app.get('/api/cms-media/:filename', handleMissingCmsMedia);
  app.get('/cms-media/:filename', handleMissingCmsMedia);

  const ANONYMOUS_CMS_CAPS: CmsRoleCapabilities = {
    role: 'viewer' as any,
    label: 'Unauthenticated',
    description: 'Unauthenticated access with zero CMS permissions',
    canCreateDrafts: false,
    canEditPages: false,
    canPublishPages: false,
    canDeletePages: false,
    canManageNavigation: false,
    canManageMedia: false,
    canDeleteMedia: false,
    canManageBanners: false,
    canManagePromotions: false,
    canManageSupportAndSettings: false
  };

  const getCmsActorAndRole = (req: Request) => {
    const session = req.adminSession || resolveAdminSession(req);
    const { actor } = getRequestActor(req);
    if (!session) {
      return {
        actor: 'Anonymous',
        caps: ANONYMOUS_CMS_CAPS
      };
    }
    const cmsRoleHeader = req.header('x-cms-role');
    const canSwitchRole = session.role === 'super_admin' || session.cmsRole === 'super_admin';
    const effectiveRole =
      canSwitchRole && cmsRoleHeader ? String(cmsRoleHeader) : session.cmsRole || 'super_admin';
    const caps = resolveCmsRoleCapabilities(effectiveRole);
    return { actor, caps };
  };

  // Helper to get combined product list from db + custom_products
  const getDbProducts = (db: ReturnType<typeof readDb>) => db.custom_products || [];

  // =========================================================================
  // 1. PUBLIC STOREFRONT ENDPOINTS
  // =========================================================================
  app.get('/api/cms/public', (req, res) => {
    const db = readDb();
    const version = getDbVersion();
    const etag = `W/"bx-cms-v${version}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, must-revalidate');
    res.setHeader('Vary', 'Accept-Encoding');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    return res.json({
      ok: true,
      version,
      data: buildCmsPublicPayload(db.cms, db.seo_marketing)
    });
  });

  app.post('/api/cms/contact', async (req, res) => {
    const body = req.body || {};

    // 1. Honeypot anti-spam trap (silently discard automated bot fills)
    if (body.website && String(body.website).trim() !== '') {
      return res.status(200).json({
        ok: true,
        delivered: true,
        emailDeliveryStatus: 'sent',
        message:
          'Thank you for contacting BanglaXpress! Your message has been submitted successfully. Our support team will get back to you soon.'
      });
    }

    // 2. Optional bot-speed guard (reject sub-700ms automated form submits if client sent formLoadedAt)
    const formLoadedAt = Number(body.formLoadedAt);
    if (Number.isFinite(formLoadedAt) && formLoadedAt > 0) {
      const elapsedMs = Date.now() - formLoadedAt;
      if (elapsedMs >= 0 && elapsedMs < 700) {
        return res.status(429).json({
          ok: false,
          code: 'SPAM_GUARD',
          error: 'Please take a moment before submitting your message.'
        });
      }
    }

    // 3. Per-IP sliding-window rate limiting (max 5/minute, max 20/hour)
    const rawForwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = rawForwarded || String(req.ip || 'unknown');
    const nowMs = Date.now();
    const hourTimestamps = (contactRateLimitMap.get(ip) || []).filter(
      (ts) => nowMs - ts < 3_600_000
    );
    const minuteTimestamps = hourTimestamps.filter((ts) => nowMs - ts < 60_000);
    if (minuteTimestamps.length >= 5 || hourTimestamps.length >= 20) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many messages sent recently. Please wait a minute before trying again.'
      });
    }

    // 4. Server-side sanitization & header-injection stripping
    const name = stripHeaderInjection(sanitizePlainText(body.name || '', 120), 120);
    const phone = stripHeaderInjection(sanitizePlainText(body.phone || '', 30), 30);
    const email = stripHeaderInjection(sanitizePlainText(body.email || '', 160), 160);
    const rawSubject = stripHeaderInjection(sanitizePlainText(body.subject || '', 180), 180);
    const message = sanitizePlainText(body.message || '', 3000);
    const idempotencyKey = stripHeaderInjection(body.idempotencyKey || '', 80);

    // 5. Strict field validation
    if (!name || name.length < 2) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Please enter your full name (at least 2 characters).'
      });
    }
    if (!phone) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Phone number is required.'
      });
    }
    if (!isValidPhoneNumber(phone)) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error:
          'Please enter a valid phone number (e.g., 01XXXXXXXXX or +8801XXXXXXXXX).'
      });
    }
    if (email && !isValidEmailAddress(email)) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Please enter a valid email address or leave it blank.'
      });
    }
    if (!message || message.length < 5) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Please write your message (at least 5 characters).'
      });
    }
    if (String(body.message || '').trim().length > 3000) {
      return res.status(400).json({
        ok: false,
        code: 'VALIDATION_ERROR',
        error: 'Message is too long. Maximum length is 3,000 characters.'
      });
    }

    // 6. Duplicate submission prevention (idempotency key + 2-minute content fingerprint)
    const contentHash = crypto
      .createHash('sha256')
      .update(
        `${ip}|${phone.replace(/\D/g, '')}|${email.toLowerCase()}|${rawSubject.toLowerCase()}|${message.toLowerCase()}`
      )
      .digest('hex');

    // Prune stale dedupe keys
    for (const [k, v] of contactDuplicateHashMap.entries()) {
      if (nowMs - v.timestamp > 120_000) contactDuplicateHashMap.delete(k);
    }
    for (const [k, v] of contactIdempotencyMap.entries()) {
      if (nowMs - v.timestamp > 300_000) contactIdempotencyMap.delete(k);
    }

    if (idempotencyKey && contactIdempotencyMap.has(idempotencyKey)) {
      const existingEntry = contactIdempotencyMap.get(idempotencyKey)!;
      return res.status(409).json({
        ok: false,
        duplicate: true,
        submissionId: existingEntry.submissionId,
        code: 'DUPLICATE_SUBMISSION',
        error:
          'This message was already submitted. Please wait a moment before sending another inquiry.'
      });
    }
    if (contactDuplicateHashMap.has(contentHash)) {
      const existingEntry = contactDuplicateHashMap.get(contentHash)!;
      return res.status(409).json({
        ok: false,
        duplicate: true,
        submissionId: existingEntry.submissionId,
        code: 'DUPLICATE_SUBMISSION',
        error:
          'You already submitted this exact message recently. Our support team will respond shortly.'
      });
    }

    // Record rate-limit timestamp after validation passes
    hourTimestamps.push(nowMs);
    contactRateLimitMap.set(ip, hourTimestamps);

    // 7. Save inquiry in database first so customer messages are NEVER lost.
    //    If the user retries with the same idempotencyKey after a failed delivery,
    //    reuse the existing DB record instead of creating a duplicate inquiry.
    const db = readDb();
    const nowIso = new Date().toISOString();
    const existingFailedByKey = idempotencyKey
      ? db.cms.contactSubmissions.find(
          (m) => m.idempotencyKey === idempotencyKey && m.emailDeliveryStatus !== 'sent'
        )
      : undefined;

    let submission: CmsContactSubmission;
    const isRetryOfExisting = Boolean(existingFailedByKey);
    if (existingFailedByKey) {
      existingFailedByKey.name = name;
      existingFailedByKey.email = email;
      existingFailedByKey.phone = phone;
      existingFailedByKey.subject = rawSubject || 'New Customer Inquiry – BanglaXpress';
      existingFailedByKey.message = message;
      existingFailedByKey.updatedAt = nowIso;
      submission = existingFailedByKey;
    } else {
      const submissionId = generateSubmissionId();
      submission = {
        id: submissionId,
        name,
        email,
        phone,
        subject: rawSubject || 'New Customer Inquiry – BanglaXpress',
        message,
        createdAt: nowIso,
        updatedAt: nowIso,
        status: 'new',
        recipientEmail: CONTACT_RECIPIENT_EMAIL,
        sourceWebsite: CONTACT_WEBSITE_URL,
        emailDeliveryStatus: 'pending',
        emailProvider: 'none',
        emailLastError: null,
        emailSentAt: null,
        retryCount: 0,
        nextRetryAt: null,
        deliveryAttempts: [],
        adminReplies: [],
        ...(idempotencyKey ? { idempotencyKey } : {})
      };

      db.cms.contactSubmissions.unshift(submission);
      if (db.cms.contactSubmissions.length > 500) {
        db.cms.contactSubmissions = db.cms.contactSubmissions.slice(0, 500);
      }
    }
    writeDb(db);

    // 8. Attempt live backend transactional email delivery to support@banglaxpress.store
    const emailResult = await deliverContactSubmissionEmail(
      submission,
      isRetryOfExisting ? 'auto_retry' : 'submission'
    );

    // Update persisted DB record with email delivery status & audit trail
    const freshDb = readDb();
    const storedIdx = freshDb.cms.contactSubmissions.findIndex((m) => m.id === submission.id);
    if (storedIdx >= 0) {
      freshDb.cms.contactSubmissions[storedIdx] = submission;
    } else {
      freshDb.cms.contactSubmissions.unshift(submission);
    }

    appendCmsLog(freshDb.cms, {
      actor: name,
      actorRole: 'customer',
      module: 'support',
      action: `Contact Us submission (${submission.id}) — Email ${submission.emailDeliveryStatus?.toUpperCase()}`,
      details: `To: ${CONTACT_RECIPIENT_EMAIL} · Subject: "${submission.subject}" · Provider: ${emailResult.provider}${
        emailResult.error ? ` · Note: ${emailResult.error}` : ''
      }`
    });
    writeDb(freshDb);

    // 9. Return honest delivery status (never falsely report delivered if email failed)
    if (emailResult.ok && submission.emailDeliveryStatus === 'sent') {
      contactDuplicateHashMap.set(contentHash, { submissionId: submission.id, timestamp: nowMs });
      if (idempotencyKey) {
        contactIdempotencyMap.set(idempotencyKey, { submissionId: submission.id, timestamp: nowMs });
      }
      return res.status(200).json({
        ok: true,
        delivered: true,
        saved: true,
        emailDeliveryStatus: 'sent',
        submissionId: submission.id,
        message:
          'Thank you for contacting BanglaXpress! Your message has been submitted successfully. Our support team will get back to you soon.'
      });
    }

    // Email delivery failed or queued for background retry: inquiry is safely persisted in Admin Panel,
    // and customer receives the requested failure guidance while keeping their form inputs intact.
    if (submission.emailDeliveryStatus === 'pending') {
      contactDuplicateHashMap.set(contentHash, { submissionId: submission.id, timestamp: nowMs });
    }

    return res.status(submission.emailDeliveryStatus === 'pending' ? 202 : 503).json({
      ok: false,
      delivered: false,
      saved: true,
      duplicate: isRetryOfExisting,
      queued: submission.emailDeliveryStatus === 'pending',
      emailDeliveryStatus: submission.emailDeliveryStatus,
      submissionId: submission.id,
      error:
        'Sorry! We could not send your message right now. Please try again or contact us through WhatsApp.'
    });
  });

  // =========================================================================
  // 2. ADMIN CMS BOOTSTRAP
  // =========================================================================
  app.get('/api/admin/cms/bootstrap', (_req, res) => {
    const db = readDb();
    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 3. PAGES MANAGEMENT, ADVANCED EDITOR, TEMPLATES & VERSION HISTORY
  // =========================================================================
  app.post('/api/admin/cms/pages', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canCreateDrafts && !caps.canEditPages) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" does not have permission to create pages.`
      });
    }

    const body = req.body || {};
    const titleEn = String(body.titleEn || '').trim();
    if (!titleEn) {
      return res.status(400).json({ ok: false, error: 'Page Title (English) is required.' });
    }

    let desiredStatus: CmsPageStatus = body.status || 'draft';
    if ((desiredStatus === 'published' || desiredStatus === 'scheduled') && !caps.canPublishPages) {
      desiredStatus = 'draft';
    }

    const db = readDb();
    const rawSlug = normalizeSlug(body.slug || titleEn);
    let finalSlug = rawSlug;
    let counter = 2;
    while (db.cms.pages.some((p) => p.slug.toLowerCase() === finalSlug.toLowerCase())) {
      finalSlug = `${rawSlug}-${counter++}`;
    }

    const now = new Date().toISOString();
    const sanitize = (html: string) =>
      db.cms.settings.sanitizeHtmlStrict ? sanitizeCmsHtml(html) : html;

    const seoObj = {
      seoTitleEn: String(body.seo?.seoTitleEn || `${titleEn} | BanglaXpress`).trim(),
      seoTitleBn: String(body.seo?.seoTitleBn || body.titleBn || titleEn).trim(),
      metaDescriptionEn: String(body.seo?.metaDescriptionEn || body.descriptionEn || '').trim(),
      metaDescriptionBn: String(body.seo?.metaDescriptionBn || '').trim(),
      focusKeyword: String(body.seo?.focusKeyword || '').trim(),
      canonicalUrl: String(
        body.seo?.canonicalUrl || `https://banglaxpress.store${finalSlug}`
      ).trim(),
      robotsIndex: (body.seo?.robotsIndex === 'noindex' ? 'noindex' : 'index') as
        | 'index'
        | 'noindex',
      robotsFollow: (body.seo?.robotsFollow === 'nofollow' ? 'nofollow' : 'follow') as
        | 'follow'
        | 'nofollow',
      ogTitle: String(body.seo?.ogTitle || titleEn).trim(),
      ogDescription: String(body.seo?.ogDescription || body.descriptionEn || '').trim(),
      ogImage: String(body.seo?.ogImage || body.featuredImage || '').trim(),
      imageAltText: String(body.seo?.imageAltText || body.featuredImageAlt || titleEn).trim()
    };

    const pageId = `page-${Date.now()}`;
    const newPage: CmsPageRecord = {
      id: pageId,
      titleEn,
      titleBn: String(body.titleBn || titleEn).trim(),
      slug: finalSlug,
      slugBn: body.slugBn ? normalizeSlug(body.slugBn) : undefined,
      descriptionEn: String(body.descriptionEn || '').trim(),
      contentEn: sanitize(String(body.contentEn || `<h1>${titleEn}</h1><p></p>`)),
      contentBn: sanitize(String(body.contentBn || '')),
      featuredImage: String(body.featuredImage || '').trim(),
      featuredImageAlt: String(body.featuredImageAlt || '').trim(),
      category: String(body.category || 'General').trim(),
      author: actor,
      status: desiredStatus,
      scheduledAt: desiredStatus === 'scheduled' && body.scheduledAt ? String(body.scheduledAt) : null,
      templateId: body.templateId || 'custom_landing',
      seo: seoObj,
      versions: [],
      versionCounter: 1,
      isSystemPage: false,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: actor
    };

    newPage.versions.unshift({
      id: `rev-${pageId}-v1`,
      pageId,
      version: 1,
      titleEn: newPage.titleEn,
      titleBn: newPage.titleBn,
      slug: newPage.slug,
      descriptionEn: newPage.descriptionEn,
      contentEn: newPage.contentEn,
      contentBn: newPage.contentBn,
      status: newPage.status,
      seo: { ...newPage.seo },
      editedBy: actor,
      editedAt: now,
      summaryNote: String(body.revisionNote || 'Created page')
    });

    db.cms.pages.unshift(newPage);
    syncCmsPagesToSeoMetadata(db.cms, db.seo_marketing);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Created page "${newPage.titleEn}" (${newPage.status})`,
      details: `Slug: ${newPage.slug}`
    });
    appendAuditLog(db, {
      actor,
      actorRole: 'super_admin',
      action: `CMS: Created page ${newPage.slug}`,
      category: 'publish',
      status: 'success',
      details: newPage.titleEn
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      page: newPage,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.put('/api/admin/cms/pages/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canEditPages) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to edit CMS pages.`
      });
    }

    const db = readDb();
    const page = db.cms.pages.find((p) => p.id === req.params.id);
    if (!page) {
      return res.status(404).json({ ok: false, error: 'Page not found.' });
    }

    const body = req.body || {};
    const requestedStatus: CmsPageStatus = body.status || page.status;
    if (
      (requestedStatus === 'published' || requestedStatus === 'scheduled' || requestedStatus === 'unpublished') &&
      requestedStatus !== page.status &&
      !caps.canPublishPages
    ) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" cannot change publication status. Save as Draft instead.`
      });
    }

    const newSlug = body.slug ? normalizeSlug(body.slug) : page.slug;
    if (
      newSlug.toLowerCase() !== page.slug.toLowerCase() &&
      db.cms.pages.some((other) => other.id !== page.id && other.slug.toLowerCase() === newSlug.toLowerCase())
    ) {
      return res.status(409).json({ ok: false, error: `Another page already uses URL slug "${newSlug}".` });
    }

    const now = new Date().toISOString();
    // Save previous state snapshot before overwriting
    const prevSnapshot = {
      id: `rev-${page.id}-v${page.versionCounter + 1}`,
      pageId: page.id,
      version: page.versionCounter + 1,
      titleEn: page.titleEn,
      titleBn: page.titleBn,
      slug: page.slug,
      descriptionEn: page.descriptionEn,
      contentEn: page.contentEn,
      contentBn: page.contentBn,
      status: page.status,
      seo: { ...page.seo },
      editedBy: actor,
      editedAt: now,
      summaryNote: String(body.revisionNote || `Edited by ${actor}`)
    };
    page.versions.unshift(prevSnapshot);
    if (page.versions.length > 35) page.versions = page.versions.slice(0, 35);
    page.versionCounter += 1;

    // Auto-create 301 redirect if published page URL slug changed (without loops)
    if (
      newSlug !== page.slug &&
      page.status === 'published' &&
      db.cms.settings.autoCreate301OnSlugChange
    ) {
      page.previousSlugs = Array.from(new Set([...(page.previousSlugs || []), page.slug]));
      const existingRedir = db.seo_marketing.technicalSeo.redirects.find(
        (r) => r.fromPath.toLowerCase() === page.slug.toLowerCase()
      );
      if (!existingRedir) {
        db.seo_marketing.technicalSeo.redirects.unshift({
          id: `redir-cms-${Date.now()}`,
          fromPath: page.slug,
          toPath: newSlug,
          statusCode: 301,
          enabled: true,
          hits: 0,
          createdAt: now,
          createdBy: actor
        });
      }
      // Remove any inverse redirect that would loop newSlug -> page.slug
      db.seo_marketing.technicalSeo.redirects = db.seo_marketing.technicalSeo.redirects.filter(
        (r) => !(r.fromPath.toLowerCase() === newSlug.toLowerCase() && r.toPath.toLowerCase() === page.slug.toLowerCase())
      );
    }

    const sanitize = (html: string) =>
      db.cms.settings.sanitizeHtmlStrict ? sanitizeCmsHtml(html) : html;

    page.titleEn = String(body.titleEn ?? page.titleEn).trim() || page.titleEn;
    page.titleBn = String(body.titleBn ?? page.titleBn).trim();
    page.slug = newSlug;
    page.slugBn = body.slugBn ? normalizeSlug(body.slugBn) : page.slugBn;
    page.descriptionEn = String(body.descriptionEn ?? page.descriptionEn).trim();
    if (typeof body.contentEn === 'string') page.contentEn = sanitize(body.contentEn);
    if (typeof body.contentBn === 'string') page.contentBn = sanitize(body.contentBn);
    if (typeof body.featuredImage === 'string') page.featuredImage = body.featuredImage.trim();
    if (typeof body.featuredImageAlt === 'string') page.featuredImageAlt = body.featuredImageAlt.trim();
    if (typeof body.category === 'string') page.category = body.category.trim();
    if (body.templateId) page.templateId = body.templateId;
    page.status = requestedStatus;
    page.scheduledAt =
      requestedStatus === 'scheduled' ? String(body.scheduledAt || page.scheduledAt || '') : null;

    if (body.seo && typeof body.seo === 'object') {
      page.seo = {
        ...page.seo,
        ...body.seo,
        canonicalUrl: String(
          body.seo.canonicalUrl || `https://banglaxpress.store${page.slug}`
        ).trim()
      };
    } else if (page.seo.canonicalUrl.endsWith(prevSnapshot.slug)) {
      page.seo.canonicalUrl = `https://banglaxpress.store${page.slug}`;
    }

    page.updatedAt = now;
    page.updatedBy = actor;

    syncCmsPagesToSeoMetadata(db.cms, db.seo_marketing);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Updated page "${page.titleEn}" (${page.status})`,
      details: `Slug: ${page.slug} · Revision #${page.versionCounter} stored`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      page,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.post('/api/admin/cms/pages/:id/status', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    const nextStatus = req.body?.status as CmsPageStatus;
    const allowedStatuses: CmsPageStatus[] = [
      'draft',
      'published',
      'scheduled',
      'unpublished',
      'archived'
    ];
    if (!allowedStatuses.includes(nextStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid status value.' });
    }
    if (nextStatus !== 'draft' && !caps.canPublishPages) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" does not have permission to set status "${nextStatus}".`
      });
    }

    const db = readDb();
    const page = db.cms.pages.find((p) => p.id === req.params.id);
    if (!page) return res.status(404).json({ ok: false, error: 'Page not found.' });

    const prevStatus = page.status;
    page.status = nextStatus;
    page.scheduledAt = nextStatus === 'scheduled' ? String(req.body?.scheduledAt || '') : null;
    page.updatedAt = new Date().toISOString();
    page.updatedBy = actor;

    syncCmsPagesToSeoMetadata(db.cms, db.seo_marketing);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Changed "${page.titleEn}" status: ${prevStatus} → ${nextStatus}`,
      details: `Slug: ${page.slug}`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      page,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.post('/api/admin/cms/pages/:id/duplicate', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canCreateDrafts && !caps.canEditPages) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const src = db.cms.pages.find((p) => p.id === req.params.id);
    if (!src) return res.status(404).json({ ok: false, error: 'Source page not found.' });

    const now = new Date().toISOString();
    let newSlug = `${src.slug}-copy`;
    let idx = 2;
    while (db.cms.pages.some((p) => p.slug.toLowerCase() === newSlug.toLowerCase())) {
      newSlug = `${src.slug}-copy-${idx++}`;
    }

    const clone: CmsPageRecord = {
      ...JSON.parse(JSON.stringify(src)),
      id: `page-${Date.now()}`,
      titleEn: `${src.titleEn} (Copy)`,
      titleBn: src.titleBn ? `${src.titleBn} (কপি)` : '',
      slug: newSlug,
      status: 'draft',
      scheduledAt: null,
      isSystemPage: false,
      versionCounter: 1,
      versions: [],
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: actor
    };
    clone.seo.canonicalUrl = `https://banglaxpress.store${newSlug}`;
    clone.versions = [
      {
        id: `rev-${clone.id}-v1`,
        pageId: clone.id,
        version: 1,
        titleEn: clone.titleEn,
        titleBn: clone.titleBn,
        slug: clone.slug,
        descriptionEn: clone.descriptionEn,
        contentEn: clone.contentEn,
        contentBn: clone.contentBn,
        status: 'draft',
        seo: { ...clone.seo },
        editedBy: actor,
        editedAt: now,
        summaryNote: `Duplicated from "${src.titleEn}"`
      }
    ];

    db.cms.pages.unshift(clone);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Duplicated page "${src.titleEn}"`,
      details: `Created draft "${clone.slug}"`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      page: clone,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.post('/api/admin/cms/pages/:id/restore-version/:versionId', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canEditPages) {
      return res.status(403).json({ ok: false, error: 'Permission denied to restore versions.' });
    }
    const db = readDb();
    const page = db.cms.pages.find((p) => p.id === req.params.id);
    if (!page) return res.status(404).json({ ok: false, error: 'Page not found.' });

    const rev = page.versions.find((v) => v.id === req.params.versionId);
    if (!rev) return res.status(404).json({ ok: false, error: 'Revision snapshot not found.' });

    const now = new Date().toISOString();
    // Save current before rolling back
    page.versions.unshift({
      id: `rev-${page.id}-v${page.versionCounter + 1}`,
      pageId: page.id,
      version: page.versionCounter + 1,
      titleEn: page.titleEn,
      titleBn: page.titleBn,
      slug: page.slug,
      descriptionEn: page.descriptionEn,
      contentEn: page.contentEn,
      contentBn: page.contentBn,
      status: page.status,
      seo: { ...page.seo },
      editedBy: actor,
      editedAt: now,
      summaryNote: `Auto-backup before restoring Version #${rev.version}`
    });
    page.versionCounter += 1;

    page.titleEn = rev.titleEn;
    page.titleBn = rev.titleBn;
    page.descriptionEn = rev.descriptionEn;
    page.contentEn = rev.contentEn;
    page.contentBn = rev.contentBn;
    page.seo = { ...rev.seo };
    page.updatedAt = now;
    page.updatedBy = actor;

    syncCmsPagesToSeoMetadata(db.cms, db.seo_marketing);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Restored "${page.titleEn}" to Version #${rev.version}`,
      details: `Backup preserved as #${page.versionCounter}`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      page,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.delete('/api/admin/cms/pages/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canDeletePages) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to delete pages.`
      });
    }
    if (req.query.confirm !== 'true' && req.body?.confirm !== true) {
      return res.status(400).json({
        ok: false,
        error: 'Explicit confirmation is required before permanently deleting a page.'
      });
    }
    const db = readDb();
    const idx = db.cms.pages.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Page not found.' });
    const removed = db.cms.pages[idx];
    db.cms.pages.splice(idx, 1);

    syncCmsPagesToSeoMetadata(db.cms, db.seo_marketing);
    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'pages',
      action: `Permanently deleted page "${removed.titleEn}"`,
      details: `Slug: ${removed.slug}`
    });
    invalidateSitemapCache();
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 4. NAVIGATION & FOOTER LINK MANAGEMENT + VALIDATION
  // =========================================================================
  app.get('/api/admin/cms/navigation/validate', (_req, res) => {
    const db = readDb();
    const issues = validateNavigationLinks(
      db.cms.navigationLinks,
      db.cms.pages,
      db.collections,
      getDbProducts(db),
      db.seo_marketing.technicalSeo.redirects
    );
    return res.json({ ok: true, issues });
  });

  app.post('/api/admin/cms/navigation', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageNavigation) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to manage Navigation & Footer links.`
      });
    }

    const body = req.body || {};
    const labelEn = String(body.labelEn || '').trim();
    const url = String(body.url || '').trim();
    if (!labelEn || !url) {
      return res.status(400).json({ ok: false, error: 'Link Name and Destination URL are required.' });
    }

    const db = readDb();
    const now = new Date().toISOString();
    const candidate: CmsNavigationLink = {
      id: body.id || `nav-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      menuLocation: body.menuLocation || 'footer_support',
      labelEn,
      labelBn: String(body.labelBn || labelEn).trim(),
      url,
      linkType: body.linkType === 'external' || /^https?:\/\//i.test(url) ? 'external' : 'internal',
      parentId: body.parentId || null,
      displayPosition: String(body.displayPosition || body.menuLocation || 'footer_support'),
      sortOrder: Number(body.sortOrder || db.cms.navigationLinks.length + 1),
      openInNewTab: Boolean(body.openInNewTab),
      active: body.active !== undefined ? Boolean(body.active) : true,
      createdAt: now,
      updatedAt: now
    };

    const existingIdx = db.cms.navigationLinks.findIndex((l) => l.id === candidate.id);
    const simulatedList =
      existingIdx >= 0
        ? db.cms.navigationLinks.map((l, i) => (i === existingIdx ? { ...l, ...candidate } : l))
        : [...db.cms.navigationLinks, candidate];

    const issues = validateNavigationLinks(
      simulatedList,
      db.cms.pages,
      db.collections,
      getDbProducts(db),
      db.seo_marketing.technicalSeo.redirects
    ).filter((iss) => iss.linkId === candidate.id);

    if (issues.length > 0 && candidate.active && !body.confirmBrokenLinks) {
      return res.status(409).json({
        ok: false,
        requiresConfirmation: true,
        issues,
        error: issues[0].message
      });
    }

    if (existingIdx >= 0) {
      db.cms.navigationLinks[existingIdx] = {
        ...db.cms.navigationLinks[existingIdx],
        ...candidate,
        createdAt: db.cms.navigationLinks[existingIdx].createdAt
      };
    } else {
      db.cms.navigationLinks.push(candidate);
    }

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'navigation',
      action: `${existingIdx >= 0 ? 'Updated' : 'Added'} link "${candidate.labelEn}"`,
      details: `${candidate.menuLocation} → ${candidate.url}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.put('/api/admin/cms/navigation/reorder', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageNavigation) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const orderedIds = Array.isArray(req.body?.orderedIds) ? (req.body.orderedIds as string[]) : null;
    if (!orderedIds || orderedIds.length === 0) {
      return res.status(400).json({ ok: false, error: 'orderedIds array is required.' });
    }

    const db = readDb();
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => orderMap.set(id, idx + 1));

    db.cms.navigationLinks.forEach((lnk) => {
      const nextOrd = orderMap.get(lnk.id);
      if (nextOrd !== undefined) {
        lnk.sortOrder = nextOrd;
        lnk.updatedAt = new Date().toISOString();
      }
    });
    db.cms.navigationLinks.sort((a, b) => a.sortOrder - b.sortOrder);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'navigation',
      action: 'Reordered navigation & footer links',
      details: `Updated sort order for ${orderedIds.length} link(s)`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.delete('/api/admin/cms/navigation/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageNavigation) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const idx = db.cms.navigationLinks.findIndex((l) => l.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Navigation link not found.' });
    const removed = db.cms.navigationLinks[idx];
    db.cms.navigationLinks.splice(idx, 1);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'navigation',
      action: `Removed link "${removed.labelEn}"`,
      details: `Menu: ${removed.menuLocation} · URL: ${removed.url}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 5. MEDIA LIBRARY (FOLDERS CRUD, LIST, UPLOAD, REPLACE, RENAME, DELETE)
  // =========================================================================
  app.get('/api/admin/cms/media/folders', (_req, res) => {
    const db = readDb();
    if (ensureCmsMediaFolders(db.cms)) {
      writeDb(db);
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      folders: db.cms.mediaFolders || []
    });
  });

  app.post('/api/admin/cms/media/folders', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageMedia) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to create media folders.`
      });
    }

    const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
    if (rawName.length < 2 || rawName.length > 60) {
      return res.status(400).json({
        ok: false,
        error: 'Folder name must be between 2 and 60 characters.'
      });
    }

    const slug = normalizeMediaFolderSlug(rawName);
    if (!slug) {
      return res.status(400).json({
        ok: false,
        error: 'Folder name must contain alphanumeric characters.'
      });
    }

    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const folders = db.cms.mediaFolders!;
    const duplicate = folders.find(
      (f) => f.name.trim().toLowerCase() === rawName.toLowerCase() || f.slug === slug
    );
    if (duplicate) {
      return res.status(409).json({
        ok: false,
        error: `A media folder named "${duplicate.name}" already exists.`
      });
    }

    const now = new Date().toISOString();
    const createdFolder = {
      id: `fld-${slug}-${Date.now().toString(36)}`,
      name: rawName,
      slug,
      isSystem: false,
      createdAt: now,
      updatedAt: now
    };
    folders.push(createdFolder);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'media',
      action: `Created media folder "${createdFolder.name}"`,
      details: `Folder ID: ${createdFolder.id}`
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      folder: createdFolder,
      folders,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.patch('/api/admin/cms/media/folders/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageMedia) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to rename media folders.`
      });
    }

    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const folders = db.cms.mediaFolders!;
    const folder = folders.find((f) => f.id === req.params.id);
    if (!folder) {
      return res.status(404).json({ ok: false, error: 'Media folder not found.' });
    }
    if (folder.isSystem) {
      return res.status(400).json({
        ok: false,
        error: `System folder "${folder.name}" cannot be renamed.`
      });
    }

    const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ');
    if (rawName.length < 2 || rawName.length > 60) {
      return res.status(400).json({
        ok: false,
        error: 'Folder name must be between 2 and 60 characters.'
      });
    }
    const nextSlug = normalizeMediaFolderSlug(rawName);
    if (!nextSlug) {
      return res.status(400).json({
        ok: false,
        error: 'Folder name must contain alphanumeric characters.'
      });
    }

    const duplicate = folders.find(
      (f) =>
        f.id !== folder.id &&
        (f.name.trim().toLowerCase() === rawName.toLowerCase() || f.slug === nextSlug)
    );
    if (duplicate) {
      return res.status(409).json({
        ok: false,
        error: `Another folder named "${duplicate.name}" already exists.`
      });
    }

    const oldName = folder.name;
    folder.name = rawName;
    folder.slug = nextSlug;
    folder.updatedAt = new Date().toISOString();

    let updatedAssets = 0;
    db.cms.mediaAssets.forEach((asset) => {
      if (asset.folder === oldName) {
        asset.folder = rawName;
        updatedAssets++;
      }
    });

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'media',
      action: `Renamed media folder "${oldName}" → "${rawName}"`,
      details: `Updated ${updatedAssets} media asset(s).`
    });
    writeDb(db);

    return res.json({
      ok: true,
      folder,
      folders,
      updatedAssets,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.delete('/api/admin/cms/media/folders/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageMedia) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to delete media folders.`
      });
    }

    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const folders = db.cms.mediaFolders!;
    const idx = folders.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Media folder not found.' });
    }
    const target = folders[idx];
    if (target.isSystem) {
      return res.status(400).json({
        ok: false,
        error: `System folder "${target.name}" cannot be deleted.`
      });
    }

    const fallbackFolder = 'General Website Media';
    let movedAssetsCount = 0;
    db.cms.mediaAssets.forEach((asset) => {
      if (asset.folder === target.name) {
        asset.folder = fallbackFolder;
        movedAssetsCount++;
      }
    });
    folders.splice(idx, 1);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'media',
      action: `Deleted media folder "${target.name}"`,
      details:
        movedAssetsCount > 0
          ? `Moved ${movedAssetsCount} asset(s) to "${fallbackFolder}".`
          : 'Folder was empty.'
    });
    writeDb(db);

    return res.json({
      ok: true,
      folders,
      movedAssetsCount,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.get('/api/admin/cms/media', (req, res) => {
    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const folder = typeof req.query.folder === 'string' ? req.query.folder.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';

    let assets = db.cms.mediaAssets || [];
    if (folder && folder !== 'all') {
      assets = assets.filter((m) => m.folder === folder);
    }
    if (type === 'image') {
      assets = assets.filter((m) => m.mimeType.startsWith('image/'));
    } else if (type === 'video') {
      assets = assets.filter((m) => m.mimeType.startsWith('video/'));
    } else if (type === 'pdf') {
      assets = assets.filter((m) => m.mimeType === 'application/pdf');
    }
    if (search) {
      assets = assets.filter(
        (m) =>
          m.name.toLowerCase().includes(search) ||
          m.altText.toLowerCase().includes(search) ||
          m.title.toLowerCase().includes(search) ||
          m.folder.toLowerCase().includes(search)
      );
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      total: (db.cms.mediaAssets || []).length,
      folders: db.cms.mediaFolders || [],
      mediaAssets: assets
    });
  });

  app.post('/api/admin/cms/media/upload', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageMedia) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to upload media files.`
      });
    }

    const files = Array.isArray(req.body?.files) ? req.body.files : [req.body];
    if (!files.length) {
      return res.status(400).json({ ok: false, error: 'No media payload provided.' });
    }

    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const validFolders = db.cms.mediaFolders || [];
    const resolveTargetFolder = (rawInput: unknown): { ok: true; folderName: string } | { ok: false; error: string } => {
      const requested = String(rawInput || req.body?.folder || 'General Website Media').trim();
      if (!requested) {
        return { ok: true, folderName: 'General Website Media' };
      }
      const matched = validFolders.find(
        (fld) =>
          fld.id === requested ||
          fld.name.trim().toLowerCase() === requested.toLowerCase() ||
          fld.slug === normalizeMediaFolderSlug(requested)
      );
      if (!matched) {
        return {
          ok: false,
          error: `Selected folder "${requested}" does not exist. Please select a valid folder or create it first.`
        };
      }
      return { ok: true, folderName: matched.name };
    };

    const returnedAssets: CmsMediaAsset[] = [];
    const createdAssets: CmsMediaAsset[] = [];
    const reassignedAssets: CmsMediaAsset[] = [];
    let reusedCount = 0;

    for (const f of files) {
      if (!f) continue;
      const folderResolution = resolveTargetFolder(f.folder);
      if (folderResolution.ok === false) {
        return res.status(400).json({ ok: false, error: folderResolution.error });
      }
      const folder = folderResolution.folderName;
      let url = normalizeMediaUrlForMatch(String(f.url || '').trim());
      let sizeBytes = Number(f.sizeBytes || 0);
      let sizeFormatted = String(f.sizeFormatted || (sizeBytes > 0 ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB` : 'External CDN'));
      const mimeType = String(f.mimeType || 'image/jpeg').toLowerCase();
      let dimensions = String(f.dimensions || '').trim();
      let contentHash: string | undefined;

      if (f.base64Data) {
        const saved = saveUploadedCmsFile({
          fileName: String(f.name || 'upload.png'),
          mimeType,
          base64Data: String(f.base64Data),
          existingAssets: db.cms.mediaAssets
        });
        if (saved.ok === false) {
          return res.status(400).json({ ok: false, error: saved.error });
        }
        if (saved.reusedExistingAsset) {
          if (saved.reusedExistingAsset.folder !== folder) {
            saved.reusedExistingAsset.folder = folder;
            reassignedAssets.push(saved.reusedExistingAsset);
          }
          if (!saved.reusedExistingAsset.altText && f.altText) {
            saved.reusedExistingAsset.altText = String(f.altText).slice(0, 180);
          }
          returnedAssets.push(saved.reusedExistingAsset);
          reusedCount++;
          continue;
        }
        url = saved.publicUrl;
        sizeBytes = saved.sizeBytes;
        sizeFormatted = saved.sizeFormatted;
        contentHash = saved.contentHash;
        if (!dimensions || dimensions === 'Image' || dimensions === '1200 × 1200') {
          dimensions = saved.dimensions;
        }
      } else if (!url) {
        return res.status(400).json({ ok: false, error: 'Each media item requires base64Data or a valid URL.' });
      } else {
        const existingByUrl = db.cms.mediaAssets.find(
          (m) => normalizeMediaUrlForMatch(m.url) === url
        );
        if (existingByUrl) {
          if (existingByUrl.folder !== folder) {
            existingByUrl.folder = folder;
            reassignedAssets.push(existingByUrl);
          }
          if (!existingByUrl.altText && f.altText) {
            existingByUrl.altText = String(f.altText).slice(0, 180);
          }
          returnedAssets.push(existingByUrl);
          reusedCount++;
          continue;
        }
      }

      const asset: CmsMediaAsset = {
        id: `med-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        name: String(f.name || path.basename(url.split('?')[0]) || 'media-file').slice(0, 120),
        url,
        mimeType,
        sizeBytes,
        sizeFormatted,
        dimensions: dimensions || 'Image',
        folder,
        altText: String(f.altText || f.title || f.name || '').slice(0, 180),
        title: String(f.title || f.name || '').slice(0, 140),
        description: String(f.description || '').slice(0, 400),
        optimized: Boolean(f.optimized ?? true),
        uploadedAt: new Date().toISOString(),
        uploadedBy: actor,
        ...(contentHash ? { contentHash } : {}),
        focalPoint: f.focalPoint || { x: 50, y: 50 }
      };

      db.cms.mediaAssets.unshift(asset);
      createdAssets.push(asset);
      returnedAssets.push(asset);
    }

    if (createdAssets.length > 0 || reassignedAssets.length > 0) {
      const parts: string[] = [];
      if (createdAssets.length > 0) {
        parts.push(`Uploaded ${createdAssets.length} file(s): ${createdAssets.map((a) => `${a.name} (${a.folder})`).join(', ')}`);
      }
      if (reassignedAssets.length > 0) {
        parts.push(`Moved ${reassignedAssets.length} existing file(s) to ${reassignedAssets.map((a) => `${a.name} -> ${a.folder}`).join(', ')}`);
      }
      appendCmsLog(db.cms, {
        actor,
        actorRole: caps.role,
        module: 'media',
        action:
          createdAssets.length > 0
            ? `Uploaded ${createdAssets.length} media file(s)`
            : `Updated folder for ${reassignedAssets.length} media file(s)`,
        details: parts.join(' | ')
      });
      writeDb(db);
    }

    return res.json({
      ok: true,
      assets: returnedAssets,
      createdCount: createdAssets.length,
      reusedCount,
      reassignedCount: reassignedAssets.length,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.put('/api/admin/cms/media/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageMedia) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    ensureCmsMediaFolders(db.cms);
    const asset = db.cms.mediaAssets.find((m) => m.id === req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Media asset not found.' });

    const body = req.body || {};
    if (body.folder !== undefined) {
      const reqFolder = String(body.folder || '').trim();
      const matchedFolder = (db.cms.mediaFolders || []).find(
        (fld) =>
          fld.id === reqFolder ||
          fld.name.trim().toLowerCase() === reqFolder.toLowerCase() ||
          fld.slug === normalizeMediaFolderSlug(reqFolder)
      );
      if (!matchedFolder) {
        return res.status(400).json({
          ok: false,
          error: `Media folder "${reqFolder}" does not exist.`
        });
      }
      asset.folder = matchedFolder.name;
    }

    if (body.replaceBase64Data && body.mimeType) {
      const saved = saveUploadedCmsFile({
        fileName: String(body.name || asset.name),
        mimeType: String(body.mimeType),
        base64Data: String(body.replaceBase64Data)
      });
      if (saved.ok === false) {
        return res.status(400).json({ ok: false, error: saved.error });
      }
      const oldUrl = normalizeMediaUrlForMatch(asset.url);
      const oldLegacyUrl = oldUrl.startsWith('/api/cms-media/')
        ? oldUrl.replace('/api/cms-media/', '/cms-media/')
        : oldUrl;
      const newUrl = saved.publicUrl;

      asset.url = newUrl;
      asset.sizeBytes = saved.sizeBytes;
      asset.sizeFormatted = saved.sizeFormatted;
      asset.mimeType = String(body.mimeType).toLowerCase();
      asset.contentHash = saved.contentHash;
      if (saved.dimensions && saved.dimensions !== 'Image') {
        asset.dimensions = saved.dimensions;
      }

      const matchesOld = (val?: string) => {
        const n = normalizeMediaUrlForMatch(val);
        return Boolean(n && (n === oldUrl || n === oldLegacyUrl));
      };

      // Propagate replaced asset URL automatically across CMS, SEO, Collections, and Products
      db.cms.pages.forEach((p) => {
        if (matchesOld(p.featuredImage)) p.featuredImage = newUrl;
        if (matchesOld(p.seo.ogImage)) p.seo.ogImage = newUrl;
        if (oldUrl && p.contentEn.includes(oldUrl)) p.contentEn = p.contentEn.split(oldUrl).join(newUrl);
        if (oldLegacyUrl && p.contentEn.includes(oldLegacyUrl)) p.contentEn = p.contentEn.split(oldLegacyUrl).join(newUrl);
        if (oldUrl && p.contentBn.includes(oldUrl)) p.contentBn = p.contentBn.split(oldUrl).join(newUrl);
        if (oldLegacyUrl && p.contentBn.includes(oldLegacyUrl)) p.contentBn = p.contentBn.split(oldLegacyUrl).join(newUrl);
      });
      db.cms.heroBanners.forEach((b) => {
        if (matchesOld(b.desktopImageUrl)) b.desktopImageUrl = newUrl;
        if (matchesOld(b.mobileImageUrl)) b.mobileImageUrl = newUrl;
      });
      db.cms.promotions.forEach((pr) => {
        if (matchesOld(pr.bannerImageUrl)) pr.bannerImageUrl = newUrl;
      });
      db.collections.forEach((col) => {
        if (matchesOld(col.image)) col.image = newUrl;
      });
      if (Array.isArray(db.custom_products)) {
        db.custom_products.forEach((prod) => {
          if (Array.isArray(prod.images)) {
            prod.images = prod.images.map((img) => (matchesOld(img) ? newUrl : img));
          }
          if (Array.isArray(prod.mediaItems)) {
            prod.mediaItems = prod.mediaItems.map((m) =>
              matchesOld(m.url) ? { ...m, url: newUrl, mediaAssetId: asset.id } : m
            );
          }
          if (Array.isArray(prod.variants)) {
            prod.variants = prod.variants.map((v) =>
              v?.image && matchesOld(v.image) ? { ...v, image: newUrl } : v
            );
          }
          if (prod.seo) {
            if (matchesOld(prod.seo.ogImage)) prod.seo.ogImage = newUrl;
            if (matchesOld(prod.seo.twitterImage)) prod.seo.twitterImage = newUrl;
          }
        });
      }
      if (db.seo_marketing?.pagesMetadata) {
        db.seo_marketing.pagesMetadata.forEach((meta) => {
          if (matchesOld(meta.ogImage)) meta.ogImage = newUrl;
        });
      }
    } else if (typeof body.url === 'string' && body.url.trim()) {
      asset.url = normalizeMediaUrlForMatch(body.url.trim());
    }

    if (typeof body.name === 'string' && body.name.trim()) asset.name = body.name.trim();
    if (typeof body.altText === 'string') asset.altText = body.altText.trim();
    if (typeof body.title === 'string') asset.title = body.title.trim();
    if (typeof body.description === 'string') asset.description = body.description.trim();
    if (typeof body.dimensions === 'string') asset.dimensions = body.dimensions.trim();
    if (typeof body.optimized === 'boolean') asset.optimized = body.optimized;
    if (body.focalPoint) asset.focalPoint = body.focalPoint;

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'media',
      action: `Updated media "${asset.name}"`,
      details: `Folder: ${asset.folder} · Alt: ${asset.altText || 'None'}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      asset,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.get('/api/admin/cms/media/:id/usage', (req, res) => {
    const db = readDb();
    const asset = db.cms.mediaAssets.find((m) => m.id === req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Media asset not found.' });
    const usages = findMediaAssetUsage(
      asset,
      db.cms,
      getDbProducts(db),
      db.collections,
      db.seo_marketing
    );
    return res.json({ ok: true, usages });
  });

  app.delete('/api/admin/cms/media/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canDeleteMedia) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to delete media assets.`
      });
    }
    const db = readDb();
    const idx = db.cms.mediaAssets.findIndex((m) => m.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Media asset not found.' });

    const asset = db.cms.mediaAssets[idx];
    const usages = findMediaAssetUsage(
      asset,
      db.cms,
      getDbProducts(db),
      db.collections,
      db.seo_marketing
    );
    const forceDelete = req.query.force === 'true' || req.body?.force === true;

    if (usages.length > 0 && !forceDelete) {
      return res.status(409).json({
        ok: false,
        inUse: true,
        usages,
        error: `This file is actively used in ${usages.length} place(s) (${usages
          .slice(0, 3)
          .map((u) => u.sourceName)
          .join(', ')}). Confirm force delete to proceed.`
      });
    }

    db.cms.mediaAssets.splice(idx, 1);

    // Clean up local disk upload if stored under /cms-media/ or /api/cms-media/ (and not referenced by another media record)
    if (asset.url.startsWith('/cms-media/') || asset.url.startsWith('/api/cms-media/')) {
      const targetBase = path.basename(asset.url.split('?')[0]);
      const stillReferencedInLibrary = db.cms.mediaAssets.some(
        (other) => path.basename(other.url.split('?')[0]) === targetBase
      );
      if (!stillReferencedInLibrary) {
        const localPath = path.join(getCmsUploadsDir(), targetBase);
        if (fs.existsSync(localPath)) {
          try {
            fs.unlinkSync(localPath);
          } catch {
            // ignore
          }
        }
      }
    }

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'media',
      action: `Deleted media "${asset.name}"`,
      details: usages.length > 0 ? `Force-deleted while referenced in ${usages.length} item(s)` : 'Unused asset deleted'
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 6. HERO BANNER MANAGEMENT
  // =========================================================================
  app.post('/api/admin/cms/banners', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageBanners) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to manage Hero Banners.`
      });
    }

    const body = req.body || {};
    if (!String(body.titleEn || '').trim()) {
      return res.status(400).json({ ok: false, error: 'Banner title is required.' });
    }
    if (!String(body.desktopImageUrl || '').trim()) {
      return res.status(400).json({ ok: false, error: 'Desktop banner image is required.' });
    }

    const db = readDb();
    const now = new Date().toISOString();
    const existingIdx = body.id
      ? db.cms.heroBanners.findIndex((b) => b.id === body.id)
      : -1;

    const record: CmsHeroBanner = {
      id: body.id || `ban-${Date.now()}`,
      placement: body.placement || 'homepage',
      categorySlug: body.categorySlug ? String(body.categorySlug).trim() : undefined,
      badge: String(body.badge || 'Special Offer').trim(),
      badgeColor: String(body.badgeColor || 'bg-rose-600'),
      titleEn: String(body.titleEn).trim(),
      titleBn: String(body.titleBn || body.titleEn).trim(),
      subtitleEn: String(body.subtitleEn || '').trim(),
      subtitleBn: String(body.subtitleBn || body.subtitleEn || '').trim(),
      desktopImageUrl: String(body.desktopImageUrl).trim(),
      mobileImageUrl: String(body.mobileImageUrl || body.desktopImageUrl).trim(),
      ctaTextEn: String(body.ctaTextEn || 'Shop Now').trim(),
      ctaTextBn: String(body.ctaTextBn || body.ctaTextEn || 'এখনই কিনুন').trim(),
      ctaUrl: String(body.ctaUrl || '/').trim(),
      sortOrder: Number(body.sortOrder || db.cms.heroBanners.length + 1),
      startAt: body.startAt ? String(body.startAt) : null,
      endAt: body.endAt ? String(body.endAt) : null,
      active: body.active !== undefined ? Boolean(body.active) : true,
      createdAt: existingIdx >= 0 ? db.cms.heroBanners[existingIdx].createdAt : now,
      updatedAt: now
    };

    if (existingIdx >= 0) {
      db.cms.heroBanners[existingIdx] = record;
    } else {
      db.cms.heroBanners.push(record);
    }
    db.cms.heroBanners.sort((a, b) => a.sortOrder - b.sortOrder);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'banners',
      action: `${existingIdx >= 0 ? 'Updated' : 'Created'} ${record.placement} banner "${record.titleEn}"`,
      details: `Order #${record.sortOrder} · Active: ${record.active}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      banner: record,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.delete('/api/admin/cms/banners/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageBanners) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const idx = db.cms.heroBanners.findIndex((b) => b.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Banner not found.' });
    const removed = db.cms.heroBanners[idx];
    db.cms.heroBanners.splice(idx, 1);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'banners',
      action: `Deleted hero banner "${removed.titleEn}"`,
      details: `Placement: ${removed.placement}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 7. PROMOTIONAL CONTENT MANAGEMENT
  // =========================================================================
  app.post('/api/admin/cms/promotions', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManagePromotions) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to manage Promotional Content.`
      });
    }
    const body = req.body || {};
    if (!String(body.titleEn || '').trim()) {
      return res.status(400).json({ ok: false, error: 'Promotion title is required.' });
    }

    const db = readDb();
    const now = new Date().toISOString();
    const existingIdx = body.id ? db.cms.promotions.findIndex((p) => p.id === body.id) : -1;

    const record: CmsPromotionItem = {
      id: body.id || `promo-${Date.now()}`,
      sectionType: body.sectionType || 'special_offer_banner',
      badge: String(body.badge || 'Special Offer').trim(),
      titleEn: String(body.titleEn).trim(),
      titleBn: String(body.titleBn || body.titleEn).trim(),
      subtitleEn: String(body.subtitleEn || '').trim(),
      subtitleBn: String(body.subtitleBn || body.subtitleEn || '').trim(),
      bannerImageUrl: String(body.bannerImageUrl || '').trim(),
      ctaTextEn: String(body.ctaTextEn || 'Shop Offer').trim(),
      ctaTextBn: String(body.ctaTextBn || body.ctaTextEn || 'অফার দেখুন').trim(),
      ctaUrl: String(body.ctaUrl || '/').trim(),
      targetType: body.targetType || 'url',
      targetValue: String(body.targetValue || body.ctaUrl || '/').trim(),
      bgGradient: String(body.bgGradient || 'from-rose-600 to-amber-600'),
      startAt: body.startAt ? String(body.startAt) : null,
      endAt: body.endAt ? String(body.endAt) : null,
      active: body.active !== undefined ? Boolean(body.active) : true,
      sortOrder: Number(body.sortOrder || db.cms.promotions.length + 1),
      updatedAt: now
    };

    if (existingIdx >= 0) {
      db.cms.promotions[existingIdx] = record;
    } else {
      db.cms.promotions.unshift(record);
    }

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'promotions',
      action: `${existingIdx >= 0 ? 'Updated' : 'Created'} promotion "${record.titleEn}"`,
      details: `Type: ${record.sectionType} · Active: ${record.active}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      promotion: record,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.delete('/api/admin/cms/promotions/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManagePromotions) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const idx = db.cms.promotions.findIndex((p) => p.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Promotion not found.' });
    const removed = db.cms.promotions[idx];
    db.cms.promotions.splice(idx, 1);

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'promotions',
      action: `Deleted promotion "${removed.titleEn}"`,
      details: `Type: ${removed.sectionType}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  // =========================================================================
  // 8. CUSTOMER SUPPORT, FAQs, SUBMISSIONS & CONTENT SETTINGS
  // =========================================================================
  app.put('/api/admin/cms/support', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to edit Customer Support info.`
      });
    }

    const db = readDb();
    const body = req.body || {};
    db.cms.support = {
      ...db.cms.support,
      ...body,
      faqs: Array.isArray(body.faqs) ? body.faqs : db.cms.support.faqs,
      updatedAt: new Date().toISOString()
    };

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'support',
      action: 'Updated Customer Support details & FAQs',
      details: `Phone: ${db.cms.support.phone} · Email: ${db.cms.support.email}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.get('/api/admin/cms/contact-submissions', (req, res) => {
    const { caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({ ok: false, error: 'Permission denied to view customer inquiries.' });
    }
    const db = readDb();
    const bootstrap = buildCmsAdminBootstrap(
      db.cms,
      db.collections,
      getDbProducts(db),
      db.seo_marketing
    );
    return res.json({
      ok: true,
      submissions: bootstrap.contactSubmissions,
      emailTransportStatus: getEmailTransportStatus(),
      data: bootstrap
    });
  });

  app.put('/api/admin/cms/contact-submissions/:id', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const msg = db.cms.contactSubmissions.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ ok: false, error: 'Message not found.' });

    const allowedStatuses: CmsContactInquiryStatus[] = [
      'new',
      'in_progress',
      'resolved',
      'archived',
      'read'
    ];
    const requestedStatus = String(req.body?.status || '') as CmsContactInquiryStatus;
    if (!allowedStatuses.includes(requestedStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid inquiry status.' });
    }
    msg.status = requestedStatus === 'read' ? 'in_progress' : requestedStatus;
    msg.updatedAt = new Date().toISOString();

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'support',
      action: `Marked inquiry ${msg.id} from "${msg.name}" as ${msg.status}`,
      details: msg.subject
    });
    writeDb(db);

    return res.json({
      ok: true,
      submission: msg,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });

  app.post('/api/admin/cms/contact-submissions/:id/retry-email', async (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const msg = db.cms.contactSubmissions.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ ok: false, error: 'Message not found.' });

    const result = await deliverContactSubmissionEmail(msg, 'admin_retry');

    const freshDb = readDb();
    const idx = freshDb.cms.contactSubmissions.findIndex((m) => m.id === msg.id);
    if (idx >= 0) {
      freshDb.cms.contactSubmissions[idx] = msg;
    }

    appendCmsLog(freshDb.cms, {
      actor,
      actorRole: caps.role,
      module: 'support',
      action: `Admin retried email delivery for ${msg.id} (${result.ok ? 'SENT' : 'FAILED'})`,
      details: result.ok
        ? `Delivered to ${CONTACT_RECIPIENT_EMAIL} via ${result.provider} (${result.messageId || 'ok'})`
        : result.error || 'Delivery retry failed'
    });
    writeDb(freshDb);

    return res.status(result.ok ? 200 : 502).json({
      ok: result.ok,
      error: result.error,
      submission: msg,
      emailTransportStatus: getEmailTransportStatus(),
      data: buildCmsAdminBootstrap(
        freshDb.cms,
        freshDb.collections,
        getDbProducts(freshDb),
        freshDb.seo_marketing
      )
    });
  });

  app.post('/api/admin/cms/contact-submissions/:id/reply', async (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({ ok: false, error: 'Permission denied.' });
    }
    const db = readDb();
    const msg = db.cms.contactSubmissions.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ ok: false, error: 'Message not found.' });

    if (!msg.email || !isValidEmailAddress(msg.email)) {
      return res.status(400).json({
        ok: false,
        error: 'This customer did not provide a valid email address. Please reply via phone or WhatsApp.'
      });
    }

    const replySubject = stripHeaderInjection(
      req.body?.subject || `Re: ${msg.subject || 'Your BanglaXpress Inquiry'}`,
      200
    );
    const replyBody = sanitizePlainText(req.body?.body || '', 4000);
    if (!replyBody || replyBody.length < 3) {
      return res.status(400).json({ ok: false, error: 'Please write a reply message.' });
    }

    const result = await sendAdminReplyEmail({
      toEmail: msg.email,
      customerName: msg.name,
      subject: replySubject,
      body: replyBody,
      submissionId: msg.id
    });

    const freshDb = readDb();
    const stored = freshDb.cms.contactSubmissions.find((m) => m.id === msg.id);
    if (stored) {
      if (!Array.isArray(stored.adminReplies)) stored.adminReplies = [];
      stored.adminReplies.unshift({
        id: `rep-${Date.now()}`,
        sentAt: new Date().toISOString(),
        sentBy: actor,
        toEmail: msg.email,
        subject: replySubject,
        body: replyBody,
        provider: result.provider,
        status: result.ok ? 'sent' : 'failed',
        ...(result.messageId ? { messageId: result.messageId } : {}),
        ...(result.error ? { error: result.error } : {})
      });
      if (result.ok && (stored.status === 'new' || stored.status === 'read')) {
        stored.status = 'in_progress';
      }
      stored.updatedAt = new Date().toISOString();
    }

    appendCmsLog(freshDb.cms, {
      actor,
      actorRole: caps.role,
      module: 'support',
      action: `Admin reply to ${msg.email} for ${msg.id} (${result.ok ? 'SENT' : 'FAILED'})`,
      details: result.ok ? replySubject : result.error || 'Reply failed'
    });
    writeDb(freshDb);

    return res.status(result.ok ? 200 : 502).json({
      ok: result.ok,
      error: result.error,
      data: buildCmsAdminBootstrap(
        freshDb.cms,
        freshDb.collections,
        getDbProducts(freshDb),
        freshDb.seo_marketing
      )
    });
  });

  app.put('/api/admin/cms/settings', (req, res) => {
    const { actor, caps } = getCmsActorAndRole(req);
    if (!caps.canManageSupportAndSettings) {
      return res.status(403).json({
        ok: false,
        error: `Role "${caps.label}" is not permitted to change Content Settings.`
      });
    }

    const db = readDb();
    const body = req.body || {};
    db.cms.settings = {
      ...db.cms.settings,
      defaultLanguage: body.defaultLanguage === 'en' ? 'en' : 'bn',
      fallbackLanguage: body.fallbackLanguage === 'bn' ? 'bn' : 'en',
      enableScheduledPublishing:
        typeof body.enableScheduledPublishing === 'boolean'
          ? body.enableScheduledPublishing
          : db.cms.settings.enableScheduledPublishing,
      sanitizeHtmlStrict:
        typeof body.sanitizeHtmlStrict === 'boolean'
          ? body.sanitizeHtmlStrict
          : db.cms.settings.sanitizeHtmlStrict,
      autoCreate301OnSlugChange:
        typeof body.autoCreate301OnSlugChange === 'boolean'
          ? body.autoCreate301OnSlugChange
          : db.cms.settings.autoCreate301OnSlugChange,
      updatedAt: new Date().toISOString()
    };

    appendCmsLog(db.cms, {
      actor,
      actorRole: caps.role,
      module: 'settings',
      action: 'Updated CMS language, security & publishing settings',
      details: `Default: ${db.cms.settings.defaultLanguage.toUpperCase()} · Fallback: ${db.cms.settings.fallbackLanguage.toUpperCase()}`
    });
    writeDb(db);

    return res.json({
      ok: true,
      data: buildCmsAdminBootstrap(db.cms, db.collections, getDbProducts(db), db.seo_marketing)
    });
  });
}
