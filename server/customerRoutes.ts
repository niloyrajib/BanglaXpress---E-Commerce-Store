import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import type { Order, OrderItem, OrderStatus, Product } from '../src/types.ts';
import type { AdminRole, RolePermissions } from '../src/types/dropship.ts';
import type { CustomerAccountStatus } from '../src/types/customer.ts';
import { PRODUCTS, STORE_SETTINGS, VALID_COUPONS } from '../src/data/mockData.ts';
import { calculateItemBulkPricing } from '../src/utils/bulkPricing.ts';
import { validateDeliveryZoneConsistency } from '../src/utils/deliveryZone.ts';
import {
  appendAuditLog,
  readDb,
  writeDb,
  type CustomerDbRecord
} from './db.ts';
import { resolveAdminSession } from './adminAuth.ts';
import {
  getEmailTransportStatus,
  sanitizePlainText,
  stripHeaderInjection
} from './contactEmailService.ts';
import {
  sendCustomerAccountStatusEmail,
  sendCustomerContactUpdatedEmail,
  sendCustomerOrderConfirmationEmail,
  sendCustomerPasswordChangedEmail,
  sendCustomerPasswordResetEmail,
  sendCustomerWelcomeAndVerificationEmail
} from './customerEmailService.ts';
import {
  appendCustomerActivity,
  appendCustomerAdminAudit,
  buildAdminCustomerDetail,
  buildCustomerPortalSnapshot,
  computeAdminCustomerAnalytics,
  findCustomerByLoginIdentifier,
  generateNumericOtp,
  generateOpaqueToken,
  generatePermanentCustomerId,
  hashPassword,
  hashTokenOrOtp,
  maskWalletNumber,
  normalizeBangladeshMobile,
  toAdminCustomerListItem,
  toPublicCustomerProfile,
  validateEmailStrict,
  validatePasswordStrength,
  verifyPassword
} from './customerService.ts';
import {
  checkCustomerDeliveredPurchase,
  recalculateProductRatingStats
} from './reviewService.ts';
import { createPaymentTransaction, ensurePaymentCollections } from './payment/paymentRepository.ts';
import {
  generatePaymentTransactionIds,
  sanitizeIdempotencyKey,
  sanitizePaymentMethodLabel,
  signOrderPaymentCapabilityToken
} from './payment/paymentSecurity.ts';

type GetActorFn = (req: Request) => { actor: string; role: AdminRole; permissions: RolePermissions };

const CUSTOMER_SESSION_COOKIE = 'bx_customer_session';
const registerIpRateMap = new Map<string, number[]>();
const loginIpRateMap = new Map<string, number[]>();
const forgotIpRateMap = new Map<string, number[]>();

export function getClientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.ip || 'unknown');
}

export function checkSlidingRateLimit(
  map: Map<string, number[]>,
  key: string,
  maxPerMinute: number,
  maxPerHour: number
): boolean {
  const now = Date.now();
  const prev = (map.get(key) || []).filter((ts) => now - ts < 3_600_000);
  const lastMin = prev.filter((ts) => now - ts < 60_000);
  if (lastMin.length >= maxPerMinute || prev.length >= maxPerHour) {
    map.set(key, prev);
    return false;
  }
  prev.push(now);
  map.set(key, prev);
  return true;
}

function parseCookies(req: Request): Record<string, string> {
  const raw = String(req.headers.cookie || '');
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setCustomerSessionCookie(req: Request, res: Response, rawToken: string, maxAgeSeconds: number): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${CUSTOMER_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly'
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearCustomerSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${CUSTOMER_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly'
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractSessionToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = String(req.header('authorization') || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[CUSTOMER_SESSION_COOKIE]) {
    return { token: cookies[CUSTOMER_SESSION_COOKIE], viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

function verifyCookieCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.header('x-requested-with')) return true;
  const origin = String(req.header('origin') || '');
  const host = String(req.header('x-forwarded-host') || req.header('host') || '');
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function resolveAuthenticatedCustomer(req: Request): {
  customer: CustomerDbRecord | null;
  sessionId: string | null;
  errorStatus?: number;
  errorMessage?: string;
} {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) {
    return { customer: null, sessionId: null, errorStatus: 401, errorMessage: 'Authentication required.' };
  }
  if (viaCookie && !verifyCookieCsrf(req)) {
    return {
      customer: null,
      sessionId: null,
      errorStatus: 403,
      errorMessage: 'Cross-origin state mutation check failed.'
    };
  }

  const db = readDb();
  const tokenHash = hashTokenOrOtp(token);
  const nowMs = Date.now();
  const session = db.customer_sessions.find(
    (s) => s.tokenHash === tokenHash && !s.revokedAt && new Date(s.expiresAt).getTime() > nowMs
  );
  if (!session) {
    return {
      customer: null,
      sessionId: null,
      errorStatus: 401,
      errorMessage: 'Session expired or invalid. Please log in again.'
    };
  }

  const customer = db.customers.find((c) => c.id === session.customerId);
  if (!customer || customer.status === 'archived') {
    return {
      customer: null,
      sessionId: null,
      errorStatus: 401,
      errorMessage: 'Account is no longer active.'
    };
  }
  if (customer.status === 'suspended') {
    return {
      customer: null,
      sessionId: null,
      errorStatus: 403,
      errorMessage: customer.suspendedReason
        ? `Your account is suspended: ${customer.suspendedReason}`
        : 'Your account has been suspended. Please contact support@banglaxpress.store.'
    };
  }

  return { customer, sessionId: session.id };
}

export function requireCustomerAuth(req: Request, res: Response, next: NextFunction) {
  const auth = resolveAuthenticatedCustomer(req);
  if (!auth.customer) {
    if (auth.errorStatus === 401 || auth.errorStatus === 403) {
      clearCustomerSessionCookie(req, res);
    }
    return res.status(auth.errorStatus || 401).json({
      ok: false,
      code: auth.errorStatus === 403 ? 'ACCOUNT_RESTRICTED' : 'UNAUTHORIZED',
      error: auth.errorMessage || 'Authentication required.'
    });
  }
  (req as any).authenticatedCustomerId = auth.customer.id;
  (req as any).authenticatedSessionId = auth.sessionId;
  return next();
}

function getRequestOriginUrl(req: Request): string {
  const origin = String(req.header('origin') || '').trim();
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  const host = String(req.header('x-forwarded-host') || req.header('host') || '').trim();
  if (host) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    return `${proto}://${host}`;
  }
  return 'https://banglaxpress.store';
}

export function registerCustomerRoutes(
  app: Express,
  getRequestActor: GetActorFn,
  onReviewsMutated?: () => void
) {
  // =========================================================================
  // 1. CUSTOMER AUTHENTICATION & PASSWORD RECOVERY
  // =========================================================================

  // Capability & Transport check for UI notices
  app.get('/api/customer/auth/capabilities', (_req, res) => {
    const emailStatus = getEmailTransportStatus();
    return res.json({
      ok: true,
      emailConfigured: emailStatus.configured,
      emailProvider: emailStatus.activeProvider,
      smsOtpConfigured: Boolean(process.env.SMS_API_KEY?.trim()),
      smsProviderHint:
        'SMS OTP gateway (e.g., SSLWireless / BulkSMSBD) is not configured in server environment secrets.'
    });
  });

  // Register new customer
  app.post('/api/customer/auth/register', async (req, res) => {
    const body = req.body || {};

    // Anti-bot honeypot & speed guard
    if (body.website && String(body.website).trim() !== '') {
      return res.status(400).json({ ok: false, error: 'Automated submission blocked.' });
    }
    const formLoadedAt = Number(body.formLoadedAt);
    if (Number.isFinite(formLoadedAt) && formLoadedAt > 0 && Date.now() - formLoadedAt < 500) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Please take a moment before submitting your registration.'
      });
    }

    const ip = getClientIp(req);
    if (!checkSlidingRateLimit(registerIpRateMap, ip, 5, 25)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many registration attempts from your network. Please try again later.'
      });
    }

    const fullName = stripHeaderInjection(sanitizePlainText(body.fullName || '', 120), 120);
    if (fullName.length < 2) {
      return res.status(400).json({
        ok: false,
        error: 'Full name must be at least 2 characters.'
      });
    }

    const mobileCheck = normalizeBangladeshMobile(body.mobile || '');
    if (!mobileCheck.valid) {
      return res.status(400).json({ ok: false, error: mobileCheck.error });
    }

    const emailCheck = validateEmailStrict(body.email || '');
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, error: emailCheck.error });
    }

    const password = String(body.password || '');
    const confirmPassword = String(body.confirmPassword || '');
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      return res.status(400).json({ ok: false, error: pwCheck.error });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'Password and Confirm Password do not match.'
      });
    }

    if (body.acceptTerms !== true) {
      return res.status(400).json({
        ok: false,
        error: 'You must accept the Terms & Conditions and Privacy Policy.'
      });
    }

    const district = stripHeaderInjection(sanitizePlainText(body.district || 'Dhaka', 60), 60) || 'Dhaka';
    const db = readDb();

    // Prevent duplicate email or mobile
    const existingEmail = db.customers.find(
      (c) => c.email === emailCheck.email && c.status !== 'archived'
    );
    if (existingEmail) {
      return res.status(409).json({
        ok: false,
        code: 'DUPLICATE_EMAIL',
        error: 'An account with this email address already exists. Please log in instead.'
      });
    }

    const existingMobile = db.customers.find(
      (c) =>
        (c.mobile === mobileCheck.e164 || c.mobileLocal === mobileCheck.local) &&
        c.status !== 'archived'
    );
    if (existingMobile) {
      return res.status(409).json({
        ok: false,
        code: 'DUPLICATE_MOBILE',
        error: 'An account with this mobile number already exists. Please log in instead.'
      });
    }

    const nowIso = new Date().toISOString();
    const customerId = generatePermanentCustomerId(db);
    const newCustomer: CustomerDbRecord = {
      id: customerId,
      fullName,
      mobile: mobileCheck.e164,
      mobileLocal: mobileCheck.local,
      email: emailCheck.email,
      passwordHash: hashPassword(password),
      emailVerified: false,
      mobileVerified: false,
      isVerified: false,
      status: 'active',
      receiveMarketingSms: Boolean(body.receiveMarketingSms ?? true),
      district,
      termsAcceptedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      loginCount: 1,
      failedLoginAttempts: 0,
      lockoutUntil: null
    };

    db.customers.unshift(newCustomer);

    // Create initial verification token & OTP
    const rawVerifyToken = generateOpaqueToken(32);
    const rawOtp = generateNumericOtp(6);
    db.customer_verifications.unshift({
      id: `ver-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      purpose: 'email_verify',
      email: emailCheck.email,
      tokenHash: hashTokenOrOtp(rawVerifyToken),
      otpHash: hashTokenOrOtp(rawOtp),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      usedAt: null,
      attempts: 0,
      maxAttempts: 5,
      lastSentAt: nowIso,
      createdAt: nowIso
    });

    // Create authenticated session
    const sessionToken = generateOpaqueToken(32);
    const ttlSec = 7 * 24 * 3600;
    db.customer_sessions.unshift({
      id: `sess-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      tokenHash: hashTokenOrOtp(sessionToken),
      expiresAt: new Date(Date.now() + ttlSec * 1000).toISOString(),
      createdAt: nowIso,
      lastActiveAt: nowIso,
      ipAddress: ip,
      userAgent: String(req.header('user-agent') || '').slice(0, 200),
      revokedAt: null
    });

    appendCustomerActivity(db, {
      customerId,
      eventType: 'register',
      description: `Registered new customer account (${emailCheck.email}, ${mobileCheck.e164})`,
      ipAddress: ip
    });

    writeDb(db);

    // Send real verification/welcome email via Resend if configured
    const emailResult = await sendCustomerWelcomeAndVerificationEmail({
      toEmail: newCustomer.email,
      fullName: newCustomer.fullName,
      customerId: newCustomer.id,
      verificationToken: rawVerifyToken,
      otpCode: rawOtp,
      originUrl: getRequestOriginUrl(req)
    });

    if (emailResult.ok) {
      const dbAfter = readDb();
      appendCustomerActivity(dbAfter, {
        customerId,
        eventType: 'verification_sent',
        description: `Welcome & verification email delivered via ${emailResult.provider}`,
        ipAddress: ip
      });
      writeDb(dbAfter);
    }

    setCustomerSessionCookie(req, res, sessionToken, ttlSec);

    const latestDb = readDb();
    const freshCust = latestDb.customers.find((c) => c.id === customerId) || newCustomer;
    return res.status(201).json({
      ok: true,
      sessionToken,
      snapshot: buildCustomerPortalSnapshot(latestDb, freshCust),
      emailDelivery: {
        sent: emailResult.ok,
        provider: emailResult.provider,
        error: emailResult.ok ? null : emailResult.error || 'Email delivery unavailable'
      }
    });
  });

  // Customer Login
  app.post('/api/customer/auth/login', (req, res) => {
    const body = req.body || {};
    const ip = getClientIp(req);

    if (!checkSlidingRateLimit(loginIpRateMap, ip, 12, 60)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many login attempts. Please wait a minute before trying again.'
      });
    }

    const identifier = String(body.identifier || body.phoneOrEmail || '').trim();
    const password = String(body.password || '');
    const rememberMe = Boolean(body.rememberMe ?? true);

    if (!identifier || !password) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter your phone number or email and password.'
      });
    }

    const db = readDb();
    const customer = findCustomerByLoginIdentifier(db, identifier);

    if (!customer) {
      return res.status(401).json({
        ok: false,
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid phone number/email or password.'
      });
    }

    // Account lockout check
    if (customer.lockoutUntil && new Date(customer.lockoutUntil).getTime() > Date.now()) {
      const remainingMins = Math.max(
        1,
        Math.ceil((new Date(customer.lockoutUntil).getTime() - Date.now()) / 60000)
      );
      return res.status(429).json({
        ok: false,
        code: 'ACCOUNT_LOCKED',
        error: `Too many failed login attempts. Try again in ${remainingMins} minute(s).`
      });
    }

    // Account status check
    if (customer.status === 'suspended') {
      return res.status(403).json({
        ok: false,
        code: 'ACCOUNT_SUSPENDED',
        error: customer.suspendedReason
          ? `Your account has been suspended: ${customer.suspendedReason}`
          : 'Your account has been suspended. Please contact BanglaXpress support.'
      });
    }

    if (!verifyPassword(password, customer.passwordHash)) {
      const fails = Number(customer.failedLoginAttempts || 0) + 1;
      customer.failedLoginAttempts = fails;
      if (fails >= 5) {
        customer.lockoutUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      appendCustomerActivity(db, {
        customerId: customer.id,
        eventType: 'login_failed',
        description: `Failed login attempt (${fails} consecutive)`,
        ipAddress: ip
      });
      writeDb(db);
      return res.status(401).json({
        ok: false,
        code: 'INVALID_CREDENTIALS',
        error:
          fails >= 5
            ? 'Account temporarily locked for 15 minutes due to 5 failed login attempts.'
            : 'Invalid phone number/email or password.'
      });
    }

    // Valid login
    const nowIso = new Date().toISOString();
    customer.failedLoginAttempts = 0;
    customer.lockoutUntil = null;
    customer.lastLoginAt = nowIso;
    customer.loginCount = Number(customer.loginCount || 0) + 1;
    customer.updatedAt = nowIso;

    const sessionToken = generateOpaqueToken(32);
    const ttlSec = rememberMe ? 30 * 24 * 3600 : 24 * 3600;
    db.customer_sessions.unshift({
      id: `sess-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId: customer.id,
      tokenHash: hashTokenOrOtp(sessionToken),
      expiresAt: new Date(Date.now() + ttlSec * 1000).toISOString(),
      createdAt: nowIso,
      lastActiveAt: nowIso,
      ipAddress: ip,
      userAgent: String(req.header('user-agent') || '').slice(0, 200),
      revokedAt: null
    });
    if (db.customer_sessions.length > 2000) {
      db.customer_sessions = db.customer_sessions.slice(0, 2000);
    }

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'login_success',
      description: 'Customer signed in successfully',
      ipAddress: ip
    });

    writeDb(db);
    setCustomerSessionCookie(req, res, sessionToken, ttlSec);

    return res.json({
      ok: true,
      sessionToken,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Restore session (/me)
  app.get('/api/customer/auth/me', (req, res) => {
    const auth = resolveAuthenticatedCustomer(req);
    if (!auth.customer) {
      return res.status(200).json({
        ok: false,
        authenticated: false,
        snapshot: null
      });
    }
    const db = readDb();
    const sess = db.customer_sessions.find((s) => s.id === auth.sessionId);
    if (sess) {
      sess.lastActiveAt = new Date().toISOString();
      writeDb(db);
    }
    return res.json({
      ok: true,
      authenticated: true,
      snapshot: buildCustomerPortalSnapshot(db, auth.customer)
    });
  });

  // Logout
  app.post('/api/customer/auth/logout', (req, res) => {
    const { token } = extractSessionToken(req);
    if (token) {
      const db = readDb();
      const tokenHash = hashTokenOrOtp(token);
      const sess = db.customer_sessions.find((s) => s.tokenHash === tokenHash && !s.revokedAt);
      if (sess) {
        sess.revokedAt = new Date().toISOString();
        appendCustomerActivity(db, {
          customerId: sess.customerId,
          eventType: 'logout',
          description: 'Customer signed out securely',
          ipAddress: getClientIp(req)
        });
        writeDb(db);
      }
    }
    clearCustomerSessionCookie(req, res);
    return res.json({ ok: true });
  });

  // Resend Email Verification (Authenticated Customer)
  app.post('/api/customer/auth/verify-email/resend', requireCustomerAuth, async (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }
    if (customer.emailVerified) {
      return res.json({
        ok: true,
        alreadyVerified: true,
        message: 'Your email address is already verified.'
      });
    }

    const emailStatus = getEmailTransportStatus();
    if (!emailStatus.configured) {
      return res.status(503).json({
        ok: false,
        code: 'EMAIL_NOT_CONFIGURED',
        error: emailStatus.missingEnvHint
      });
    }

    // 60-second cooldown
    const recent = db.customer_verifications.find(
      (v) =>
        v.customerId === customerId &&
        v.purpose === 'email_verify' &&
        !v.usedAt &&
        Date.now() - new Date(v.lastSentAt).getTime() < 60_000
    );
    if (recent) {
      const waitSec = Math.ceil((60_000 - (Date.now() - new Date(recent.lastSentAt).getTime())) / 1000);
      return res.status(429).json({
        ok: false,
        code: 'COOLDOWN',
        retryAfterSeconds: waitSec,
        error: `Please wait ${waitSec} seconds before requesting another verification email.`
      });
    }

    const nowIso = new Date().toISOString();
    // Invalidate older unused email verification tokens
    for (const v of db.customer_verifications) {
      if (v.customerId === customerId && v.purpose === 'email_verify' && !v.usedAt) {
        v.usedAt = nowIso;
      }
    }

    const rawToken = generateOpaqueToken(32);
    const rawOtp = generateNumericOtp(6);
    db.customer_verifications.unshift({
      id: `ver-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      purpose: 'email_verify',
      email: customer.email,
      tokenHash: hashTokenOrOtp(rawToken),
      otpHash: hashTokenOrOtp(rawOtp),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      usedAt: null,
      attempts: 0,
      maxAttempts: 5,
      lastSentAt: nowIso,
      createdAt: nowIso
    });
    writeDb(db);

    const delivery = await sendCustomerWelcomeAndVerificationEmail({
      toEmail: customer.email,
      fullName: customer.fullName,
      customerId: customer.id,
      verificationToken: rawToken,
      otpCode: rawOtp,
      originUrl: getRequestOriginUrl(req)
    });

    if (!delivery.ok) {
      return res.status(502).json({
        ok: false,
        code: 'EMAIL_DELIVERY_FAILED',
        error: delivery.error || 'Failed to deliver verification email.'
      });
    }

    const db2 = readDb();
    appendCustomerActivity(db2, {
      customerId,
      eventType: 'verification_sent',
      description: `Verification email resent to ${customer.email}`,
      ipAddress: getClientIp(req)
    });
    writeDb(db2);

    return res.json({
      ok: true,
      message: `Verification code and link sent to ${customer.email}.`
    });
  });

  // Confirm Email Verification (via link token OR authenticated OTP code)
  app.post('/api/customer/auth/verify-email/confirm', (req, res) => {
    const body = req.body || {};
    const rawToken = String(body.token || '').trim();
    const rawOtp = String(body.otpCode || '').trim();

    if (!rawToken && !rawOtp) {
      return res.status(400).json({
        ok: false,
        error: 'Provide a verification code or verification link token.'
      });
    }

    const db = readDb();
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();

    let matchedRecord = null;
    if (rawToken) {
      const tokenHash = hashTokenOrOtp(rawToken);
      matchedRecord = db.customer_verifications.find(
        (v) => v.purpose === 'email_verify' && v.tokenHash === tokenHash
      );
    } else {
      const auth = resolveAuthenticatedCustomer(req);
      if (!auth.customer) {
        return res.status(401).json({
          ok: false,
          error: 'Please log in to verify your email with the 6-digit code.'
        });
      }
      matchedRecord = db.customer_verifications.find(
        (v) =>
          v.customerId === auth.customer!.id &&
          v.purpose === 'email_verify' &&
          !v.usedAt
      );
    }

    if (!matchedRecord || matchedRecord.usedAt) {
      return res.status(400).json({
        ok: false,
        error: 'This verification code or link is invalid or has already been used.'
      });
    }

    if (new Date(matchedRecord.expiresAt).getTime() <= nowMs) {
      return res.status(400).json({
        ok: false,
        error: 'Verification link or code has expired. Please request a new one.'
      });
    }

    if (matchedRecord.attempts >= matchedRecord.maxAttempts) {
      return res.status(429).json({
        ok: false,
        error: 'Maximum verification attempts exceeded. Please request a new code.'
      });
    }

    if (!rawToken) {
      const otpHash = hashTokenOrOtp(rawOtp);
      if (otpHash !== matchedRecord.otpHash) {
        matchedRecord.attempts += 1;
        writeDb(db);
        const remaining = Math.max(0, matchedRecord.maxAttempts - matchedRecord.attempts);
        return res.status(400).json({
          ok: false,
          error: `Incorrect verification code. ${remaining} attempt(s) remaining.`
        });
      }
    }

    const customer = db.customers.find((c) => c.id === matchedRecord.customerId);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer account not found.' });
    }

    matchedRecord.usedAt = nowIso;
    customer.emailVerified = true;
    customer.isVerified = true;
    customer.updatedAt = nowIso;

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'email_verified',
      description: `Email address (${customer.email}) verified successfully`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.json({
      ok: true,
      message: 'Your email address has been verified! Your account now has Verified status.',
      customer: toPublicCustomerProfile(customer)
    });
  });

  // Forgot Password Step 1: Request reset link & OTP
  app.post('/api/customer/auth/forgot-password', async (req, res) => {
    const body = req.body || {};
    const identifier = String(body.identifier || body.email || '').trim();
    const ip = getClientIp(req);

    if (!checkSlidingRateLimit(forgotIpRateMap, ip, 5, 15)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many password reset requests. Please wait before trying again.'
      });
    }

    if (!identifier) {
      return res.status(400).json({
        ok: false,
        error: 'Please enter your registered email address.'
      });
    }

    // If user enters a mobile number, check if SMS provider is configured — NEVER simulate SMS!
    if (!identifier.includes('@')) {
      const mob = normalizeBangladeshMobile(identifier);
      if (mob.valid && !process.env.SMS_API_KEY?.trim()) {
        return res.status(503).json({
          ok: false,
          code: 'SMS_NOT_CONFIGURED',
          error:
            'Mobile SMS OTP delivery is not currently configured on this server. Please enter your registered email address instead to receive a password reset link and verification code.'
        });
      }
      return res.status(400).json({
        ok: false,
        error: 'Please enter a valid registered email address.'
      });
    }

    const emailCheck = validateEmailStrict(identifier);
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, error: emailCheck.error });
    }

    // Check genuine email transport availability BEFORE reporting success
    const emailStatus = getEmailTransportStatus();
    if (!emailStatus.configured) {
      return res.status(503).json({
        ok: false,
        code: 'EMAIL_NOT_CONFIGURED',
        error:
          'Email delivery is not configured on this server (RESEND_API_KEY missing). Password reset cannot be sent until email transport is configured.'
      });
    }

    const db = readDb();
    const customer = db.customers.find(
      (c) => c.email === emailCheck.email && c.status !== 'archived'
    );

    // Prevent account enumeration: return neutral message when no matching account exists
    if (!customer) {
      return res.json({
        ok: true,
        cooldownSeconds: 60,
        message:
          'If an active account is registered with that email address, a password reset link and verification code have been sent.'
      });
    }

    if (customer.status === 'suspended') {
      return res.json({
        ok: true,
        cooldownSeconds: 60,
        message:
          'If an active account is registered with that email address, a password reset link and verification code have been sent.'
      });
    }

    // Enforce 60s resend cooldown per customer
    const recentReset = db.customer_verifications.find(
      (v) =>
        v.customerId === customer.id &&
        v.purpose === 'password_reset' &&
        !v.usedAt &&
        Date.now() - new Date(v.lastSentAt).getTime() < 60_000
    );
    if (recentReset) {
      const waitSec = Math.ceil(
        (60_000 - (Date.now() - new Date(recentReset.lastSentAt).getTime())) / 1000
      );
      return res.status(429).json({
        ok: false,
        code: 'COOLDOWN',
        retryAfterSeconds: waitSec,
        error: `Please wait ${waitSec} seconds before requesting another password reset email.`
      });
    }

    const nowIso = new Date().toISOString();
    // Invalidate previous unused password reset tokens for this customer
    for (const v of db.customer_verifications) {
      if (v.customerId === customer.id && v.purpose === 'password_reset' && !v.usedAt) {
        v.usedAt = nowIso;
      }
    }

    const resetToken = generateOpaqueToken(32);
    const otpCode = generateNumericOtp(6);
    db.customer_verifications.unshift({
      id: `rst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId: customer.id,
      purpose: 'password_reset',
      email: customer.email,
      tokenHash: hashTokenOrOtp(resetToken),
      otpHash: hashTokenOrOtp(otpCode),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      usedAt: null,
      attempts: 0,
      maxAttempts: 5,
      lastSentAt: nowIso,
      createdAt: nowIso
    });
    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'password_reset_requested',
      description: `Password reset email requested for ${customer.email}`,
      ipAddress: ip
    });
    writeDb(db);

    const delivery = await sendCustomerPasswordResetEmail({
      toEmail: customer.email,
      fullName: customer.fullName,
      resetToken,
      otpCode,
      originUrl: getRequestOriginUrl(req)
    });

    if (!delivery.ok) {
      return res.status(502).json({
        ok: false,
        code: 'EMAIL_DELIVERY_FAILED',
        error: delivery.error || 'Failed to send password reset email. Please try again shortly.'
      });
    }

    return res.json({
      ok: true,
      cooldownSeconds: 60,
      message:
        'If an active account is registered with that email address, a password reset link and verification code have been sent.'
    });
  });

  // Forgot Password Step 2 (optional OTP/token pre-check before new password screen)
  app.post('/api/customer/auth/verify-reset-code', (req, res) => {
    const body = req.body || {};
    const rawToken = String(body.token || '').trim();
    const rawEmail = String(body.email || '').trim();
    const rawOtp = String(body.otpCode || '').trim();

    const db = readDb();
    const nowMs = Date.now();
    let rec = null;

    if (rawToken) {
      const th = hashTokenOrOtp(rawToken);
      rec = db.customer_verifications.find(
        (v) => v.purpose === 'password_reset' && v.tokenHash === th
      );
    } else if (rawEmail && rawOtp) {
      const emailCheck = validateEmailStrict(rawEmail);
      if (!emailCheck.valid) {
        return res.status(400).json({ ok: false, error: emailCheck.error });
      }
      rec = db.customer_verifications.find(
        (v) => v.purpose === 'password_reset' && v.email === emailCheck.email && !v.usedAt
      );
      if (rec) {
        if (rec.attempts >= rec.maxAttempts) {
          return res.status(429).json({
            ok: false,
            error: 'Maximum verification attempts reached. Please request a new reset code.'
          });
        }
        if (hashTokenOrOtp(rawOtp) !== rec.otpHash) {
          rec.attempts += 1;
          writeDb(db);
          return res.status(400).json({
            ok: false,
            error: `Invalid verification code. ${Math.max(0, rec.maxAttempts - rec.attempts)} attempt(s) remaining.`
          });
        }
      }
    }

    if (!rec || rec.usedAt || new Date(rec.expiresAt).getTime() <= nowMs) {
      return res.status(400).json({
        ok: false,
        error: 'Reset link or verification code is invalid or expired.'
      });
    }

    return res.json({
      ok: true,
      email: rec.email
    });
  });

  // Forgot Password Step 3: Complete Reset Password
  app.post('/api/customer/auth/reset-password', async (req, res) => {
    const body = req.body || {};
    const rawToken = String(body.token || '').trim();
    const rawEmail = String(body.email || '').trim();
    const rawOtp = String(body.otpCode || '').trim();
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      return res.status(400).json({ ok: false, error: pwCheck.error });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'New password and Confirm Password do not match.'
      });
    }

    const db = readDb();
    const nowMs = Date.now();
    const nowIso = new Date().toISOString();
    let rec = null;

    if (rawToken) {
      const th = hashTokenOrOtp(rawToken);
      rec = db.customer_verifications.find(
        (v) => v.purpose === 'password_reset' && v.tokenHash === th
      );
    } else if (rawEmail && rawOtp) {
      const emailCheck = validateEmailStrict(rawEmail);
      if (!emailCheck.valid) {
        return res.status(400).json({ ok: false, error: emailCheck.error });
      }
      rec = db.customer_verifications.find(
        (v) => v.purpose === 'password_reset' && v.email === emailCheck.email && !v.usedAt
      );
      if (rec) {
        if (rec.attempts >= rec.maxAttempts) {
          return res.status(429).json({
            ok: false,
            error: 'Maximum verification attempts reached. Please request a new reset code.'
          });
        }
        if (hashTokenOrOtp(rawOtp) !== rec.otpHash) {
          rec.attempts += 1;
          writeDb(db);
          return res.status(400).json({
            ok: false,
            error: `Invalid verification code. ${Math.max(0, rec.maxAttempts - rec.attempts)} attempt(s) remaining.`
          });
        }
      }
    } else {
      return res.status(400).json({
        ok: false,
        error: 'Missing reset token or email + verification code.'
      });
    }

    if (!rec || rec.usedAt || new Date(rec.expiresAt).getTime() <= nowMs) {
      return res.status(400).json({
        ok: false,
        error: 'Password reset link or code is invalid or expired.'
      });
    }

    const customer = db.customers.find((c) => c.id === rec.customerId && c.status !== 'archived');
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer account not found.' });
    }

    customer.passwordHash = hashPassword(newPassword);
    customer.failedLoginAttempts = 0;
    customer.lockoutUntil = null;
    customer.updatedAt = nowIso;

    // Single-use & invalidate all reset tokens for this customer
    for (const v of db.customer_verifications) {
      if (v.customerId === customer.id && v.purpose === 'password_reset' && !v.usedAt) {
        v.usedAt = nowIso;
      }
    }

    // Revoke all existing sessions for security
    for (const s of db.customer_sessions) {
      if (s.customerId === customer.id && !s.revokedAt) {
        s.revokedAt = nowIso;
      }
    }

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'password_reset_completed',
      description: 'Password successfully reset and existing sessions revoked',
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    clearCustomerSessionCookie(req, res);

    // Best-effort confirmation email
    await sendCustomerPasswordChangedEmail({
      toEmail: customer.email,
      fullName: customer.fullName
    }).catch(() => {});

    return res.json({
      ok: true,
      message: 'Your password has been updated successfully. You can now log in with your new password.'
    });
  });

  // =========================================================================
  // 2. AUTHENTICATED CUSTOMER PORTAL ROUTES (STRICTLY OWNED BY req.customer)
  // =========================================================================

  app.get('/api/customer/portal', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    return res.json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Update Profile
  app.put('/api/customer/profile', requireCustomerAuth, async (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const body = req.body || {};
    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    const fullName = stripHeaderInjection(sanitizePlainText(body.fullName || customer.fullName, 120), 120);
    if (fullName.length < 2) {
      return res.status(400).json({ ok: false, error: 'Full name must be at least 2 characters.' });
    }

    const mobileCheck = normalizeBangladeshMobile(body.mobile || customer.mobile);
    if (!mobileCheck.valid) {
      return res.status(400).json({ ok: false, error: mobileCheck.error });
    }

    const emailCheck = validateEmailStrict(body.email || customer.email);
    if (!emailCheck.valid) {
      return res.status(400).json({ ok: false, error: emailCheck.error });
    }

    const duplicateEmail = db.customers.find(
      (c) => c.id !== customerId && c.email === emailCheck.email && c.status !== 'archived'
    );
    if (duplicateEmail) {
      return res.status(409).json({ ok: false, error: 'This email is already used by another account.' });
    }

    const duplicateMobile = db.customers.find(
      (c) =>
        c.id !== customerId &&
        c.status !== 'archived' &&
        (c.mobile === mobileCheck.e164 || c.mobileLocal === mobileCheck.local)
    );
    if (duplicateMobile) {
      return res.status(409).json({ ok: false, error: 'This mobile number is already used by another account.' });
    }

    const changes: string[] = [];
    const oldEmail = customer.email;
    const emailChanged = emailCheck.email !== customer.email;
    const mobileChanged = mobileCheck.e164 !== customer.mobile;

    if (fullName !== customer.fullName) changes.push(`Name updated to ${fullName}`);
    if (emailChanged) {
      changes.push(`Email changed to ${emailCheck.email}`);
      customer.emailVerified = false;
      customer.isVerified = false;
    }
    if (mobileChanged) {
      changes.push(`Mobile changed to ${mobileCheck.e164}`);
      customer.mobileVerified = false;
    }

    customer.fullName = fullName;
    customer.email = emailCheck.email;
    customer.mobile = mobileCheck.e164;
    customer.mobileLocal = mobileCheck.local;
    customer.district =
      stripHeaderInjection(sanitizePlainText(body.district || customer.district || 'Dhaka', 60), 60) ||
      'Dhaka';
    if (typeof body.receiveMarketingSms === 'boolean') {
      customer.receiveMarketingSms = body.receiveMarketingSms;
    }
    customer.updatedAt = new Date().toISOString();

    appendCustomerActivity(db, {
      customerId,
      eventType: 'profile_updated',
      description: changes.length > 0 ? changes.join('; ') : 'Profile preferences updated',
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    if (emailChanged || mobileChanged) {
      await sendCustomerContactUpdatedEmail({
        toEmail: oldEmail,
        fullName: customer.fullName,
        changeSummary: changes.join(', ')
      }).catch(() => {});
    }

    return res.json({
      ok: true,
      message: emailChanged
        ? 'Profile updated. Please verify your new email address.'
        : 'Profile updated successfully.',
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Authenticated Change Password
  app.post('/api/customer/password', requireCustomerAuth, async (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const currentSessionId = String((req as any).authenticatedSessionId);
    const body = req.body || {};

    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    const confirmPassword = String(body.confirmPassword || '');

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    if (!verifyPassword(currentPassword, customer.passwordHash)) {
      return res.status(400).json({ ok: false, error: 'Current password is incorrect.' });
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      return res.status(400).json({ ok: false, error: pwCheck.error });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'New password and confirmation do not match.'
      });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({
        ok: false,
        error: 'New password must be different from your current password.'
      });
    }

    const nowIso = new Date().toISOString();
    customer.passwordHash = hashPassword(newPassword);
    customer.updatedAt = nowIso;

    // Revoke other active sessions
    for (const s of db.customer_sessions) {
      if (s.customerId === customerId && s.id !== currentSessionId && !s.revokedAt) {
        s.revokedAt = nowIso;
      }
    }

    appendCustomerActivity(db, {
      customerId,
      eventType: 'password_changed',
      description: 'Customer changed account password and signed out other sessions',
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    await sendCustomerPasswordChangedEmail({
      toEmail: customer.email,
      fullName: customer.fullName
    }).catch(() => {});

    return res.json({
      ok: true,
      message: 'Password changed successfully.'
    });
  });

  // Address Book: Create
  app.post('/api/customer/addresses', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const body = req.body || {};

    const fullName = stripHeaderInjection(sanitizePlainText(body.fullName || '', 120), 120);
    const addressLine = sanitizePlainText(body.address || '', 300);
    const city = stripHeaderInjection(sanitizePlainText(body.city || '', 80), 80);
    const division = stripHeaderInjection(sanitizePlainText(body.division || '', 80), 80);
    const district = stripHeaderInjection(sanitizePlainText(body.district || city || 'Dhaka', 80), 80);
    const mobCheck = normalizeBangladeshMobile(body.phone || '');

    if (!fullName || !addressLine || !city || !mobCheck.valid) {
      return res.status(400).json({
        ok: false,
        error: !mobCheck.valid
          ? mobCheck.error
          : 'Recipient name, valid mobile number, street address, and city are required.'
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const existingCount = db.customer_addresses.filter((a) => a.customerId === customerId).length;
    if (existingCount >= 10) {
      return res.status(400).json({ ok: false, error: 'Maximum 10 saved addresses allowed.' });
    }

    const makeDefaultShipping = existingCount === 0 || Boolean(body.isDefaultShipping);
    const makeDefaultBilling = existingCount === 0 || Boolean(body.isDefaultBilling);

    if (makeDefaultShipping) {
      for (const a of db.customer_addresses) {
        if (a.customerId === customerId) a.isDefaultShipping = false;
      }
    }
    if (makeDefaultBilling) {
      for (const a of db.customer_addresses) {
        if (a.customerId === customerId) a.isDefaultBilling = false;
      }
    }

    const nowIso = new Date().toISOString();
    const label = body.label === 'Office' || body.label === 'Other' ? body.label : 'Home';
    db.customer_addresses.unshift({
      id: `addr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      label,
      fullName,
      phone: mobCheck.e164,
      address: addressLine,
      city,
      division: division || district,
      district,
      isDefaultShipping: makeDefaultShipping,
      isDefaultBilling: makeDefaultBilling,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    appendCustomerActivity(db, {
      customerId,
      eventType: 'address_added',
      description: `Added ${label} address in ${city}`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Address Book: Update (Ownership enforced)
  app.put('/api/customer/addresses/:id', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const addrId = String(req.params.id || '');
    const body = req.body || {};

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const target = db.customer_addresses.find((a) => a.id === addrId);

    if (!target || target.customerId !== customerId) {
      return res.status(404).json({ ok: false, error: 'Address not found.' });
    }

    if (body.fullName !== undefined) {
      const fn = stripHeaderInjection(sanitizePlainText(body.fullName, 120), 120);
      if (fn.length < 2) return res.status(400).json({ ok: false, error: 'Invalid recipient name.' });
      target.fullName = fn;
    }
    if (body.phone !== undefined) {
      const mobCheck = normalizeBangladeshMobile(body.phone);
      if (!mobCheck.valid) return res.status(400).json({ ok: false, error: mobCheck.error });
      target.phone = mobCheck.e164;
    }
    if (body.address !== undefined) {
      const addrText = sanitizePlainText(body.address, 300);
      if (!addrText) return res.status(400).json({ ok: false, error: 'Address is required.' });
      target.address = addrText;
    }
    if (body.city !== undefined) {
      target.city = stripHeaderInjection(sanitizePlainText(body.city, 80), 80) || target.city;
    }
    if (body.division !== undefined) {
      target.division = stripHeaderInjection(sanitizePlainText(body.division, 80), 80) || target.division;
    }
    if (body.district !== undefined) {
      target.district = stripHeaderInjection(sanitizePlainText(body.district, 80), 80) || target.district;
    }
    if (body.label === 'Home' || body.label === 'Office' || body.label === 'Other') {
      target.label = body.label;
    }

    if (body.isDefaultShipping === true) {
      for (const a of db.customer_addresses) {
        if (a.customerId === customerId) a.isDefaultShipping = a.id === addrId;
      }
    }
    if (body.isDefaultBilling === true) {
      for (const a of db.customer_addresses) {
        if (a.customerId === customerId) a.isDefaultBilling = a.id === addrId;
      }
    }

    target.updatedAt = new Date().toISOString();
    appendCustomerActivity(db, {
      customerId,
      eventType: 'address_updated',
      description: `Updated address (${target.label}, ${target.city})`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Address Book: Delete (Ownership enforced)
  app.delete('/api/customer/addresses/:id', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const addrId = String(req.params.id || '');
    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const target = db.customer_addresses.find((a) => a.id === addrId);

    if (!target || target.customerId !== customerId) {
      return res.status(404).json({ ok: false, error: 'Address not found.' });
    }

    db.customer_addresses = db.customer_addresses.filter((a) => a.id !== addrId);
    const remaining = db.customer_addresses.filter((a) => a.customerId === customerId);
    if (remaining.length > 0 && !remaining.some((a) => a.isDefaultShipping)) {
      remaining[0].isDefaultShipping = true;
    }
    if (remaining.length > 0 && !remaining.some((a) => a.isDefaultBilling)) {
      remaining[0].isDefaultBilling = true;
    }

    appendCustomerActivity(db, {
      customerId,
      eventType: 'address_deleted',
      description: `Deleted address (${target.label}, ${target.city})`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Payment Options: Add (masked display only, never raw credentials)
  app.post('/api/customer/payments', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const body = req.body || {};
    const type = body.type;
    if (!['bkash', 'nagad', 'rocket', 'card', 'cod'].includes(type)) {
      return res.status(400).json({ ok: false, error: 'Unsupported payment method type.' });
    }

    let maskedAccount = 'Cash on Delivery';
    if (type !== 'cod') {
      const rawAccount = String(body.accountNumber || '').trim();
      if (!rawAccount || rawAccount.length < 4) {
        return res.status(400).json({
          ok: false,
          error: 'Please enter a valid wallet number or last 4 digits.'
        });
      }
      maskedAccount = maskWalletNumber(rawAccount);
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const existing = db.customer_payment_options.filter((p) => p.customerId === customerId);
    const isDefault = existing.length === 0 || Boolean(body.isDefault);
    if (isDefault) {
      for (const p of db.customer_payment_options) {
        if (p.customerId === customerId) p.isDefault = false;
      }
    }

    const label =
      stripHeaderInjection(sanitizePlainText(body.label || '', 60), 60) ||
      `${String(type).toUpperCase()} Option`;

    db.customer_payment_options.unshift({
      id: `pm-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      type,
      label,
      maskedAccount,
      isDefault,
      createdAt: new Date().toISOString()
    });

    appendCustomerActivity(db, {
      customerId,
      eventType: 'payment_added',
      description: `Added payment option (${String(type).toUpperCase()})`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Payment Options: Delete
  app.delete('/api/customer/payments/:id', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const pmId = String(req.params.id || '');
    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const target = db.customer_payment_options.find((p) => p.id === pmId);
    if (!target || target.customerId !== customerId) {
      return res.status(404).json({ ok: false, error: 'Payment option not found.' });
    }
    db.customer_payment_options = db.customer_payment_options.filter((p) => p.id !== pmId);
    appendCustomerActivity(db, {
      customerId,
      eventType: 'payment_deleted',
      description: `Removed payment option (${target.label})`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);
    return res.json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Wishlist Sync & Toggle
  app.post('/api/customer/wishlist/toggle', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const productId = stripHeaderInjection(String(req.body?.productId || ''), 100);
    if (!productId) {
      return res.status(400).json({ ok: false, error: 'Product ID required.' });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const existsIdx = db.customer_wishlists.findIndex(
      (w) => w.customerId === customerId && w.productId === productId
    );
    let added = false;
    if (existsIdx >= 0) {
      db.customer_wishlists.splice(existsIdx, 1);
    } else {
      db.customer_wishlists.unshift({
        customerId,
        productId,
        addedAt: new Date().toISOString()
      });
      added = true;
    }
    writeDb(db);

    return res.json({
      ok: true,
      added,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Place Order (Both Authenticated Customer and Guest Storefront Orders persist into db.store_orders)
  app.post('/api/orders', async (req, res) => {
    const { token: suppliedToken } = extractSessionToken(req);
    const auth = resolveAuthenticatedCustomer(req);

    // If caller presented a session token/cookie that is now expired, revoked, or restricted, fail cleanly
    if (suppliedToken && !auth.customer) {
      clearCustomerSessionCookie(req, res);
      return res.status(auth.errorStatus || 401).json({
        ok: false,
        code: 'SESSION_EXPIRED',
        error:
          auth.errorMessage ||
          'Your login session has expired or is invalid. Please log in again or continue as guest.'
      });
    }

    const body = req.body || {};
    const rawOrder = (body.order || body) as Order;

    if (!rawOrder || !rawOrder.id || !Array.isArray(rawOrder.items) || rawOrder.items.length === 0) {
      return res.status(400).json({ ok: false, error: 'Valid order payload with items is required.' });
    }

    const db = readDb();
    const cleanOrderId = sanitizePlainText(String(rawOrder.id || ''), 48).trim();
    const cleanClientRequestId = rawOrder.clientRequestId
      ? sanitizePlainText(String(rawOrder.clientRequestId), 80).trim()
      : undefined;

    if (!cleanOrderId) {
      return res.status(400).json({ ok: false, error: 'Order ID is required.' });
    }

    // Idempotency / duplicate submission protection
    const existing = db.store_orders.find(
      (o) => o.id === cleanOrderId || (cleanClientRequestId && o.clientRequestId === cleanClientRequestId)
    );
    if (existing) {
      return res.status(200).json({
        ok: true,
        deduplicated: true,
        order: existing,
        orderPaymentToken: signOrderPaymentCapabilityToken(existing)
      });
    }

    // Recipient validation & normalization
    const recipientName = sanitizePlainText(rawOrder.customerName || '', 120).trim();
    if (recipientName.length < 2) {
      return res.status(400).json({ ok: false, error: 'Recipient full name is required.' });
    }

    const mobileCheck = normalizeBangladeshMobile(rawOrder.phone || '');
    if (!mobileCheck.valid) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_MOBILE',
        error: mobileCheck.error || 'Enter a valid 11-digit Bangladesh mobile number (e.g., 017XXXXXXXX).'
      });
    }

    const recipientAddress = sanitizePlainText(rawOrder.address || '', 400).trim();
    if (recipientAddress.length < 5) {
      return res.status(400).json({ ok: false, error: 'Detailed delivery address is required.' });
    }

    let recipientEmail: string | undefined;
    const rawEmailTrimmed = String(rawOrder.customerEmail || '').trim();
    if (rawEmailTrimmed) {
      const emailCheck = validateEmailStrict(rawEmailTrimmed);
      if (!emailCheck.valid) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_EMAIL',
          error: emailCheck.error || 'Please enter a valid email address.'
        });
      }
      recipientEmail = emailCheck.email;
    }

    const cityDivision: 'Inside Dhaka' | 'Dhaka Suburbs' | 'Outside Dhaka' =
      rawOrder.cityDivision === 'Outside Dhaka'
        ? 'Outside Dhaka'
        : rawOrder.cityDivision === 'Dhaka Suburbs'
        ? 'Dhaka Suburbs'
        : 'Inside Dhaka';
    const rawDistrict = sanitizePlainText(rawOrder.district || '', 80).trim();

    const zoneValidation = validateDeliveryZoneConsistency({
      cityDivision,
      district: rawDistrict,
      address: recipientAddress
    });
    if (!zoneValidation.valid) {
      return res.status(400).json({
        ok: false,
        code: 'DELIVERY_ZONE_MISMATCH',
        error:
          zoneValidation.error ||
          'Selected delivery zone does not match the delivery district or address.'
      });
    }

    const paymentMethod = sanitizePlainText(String(rawOrder.paymentMethod || 'cod'), 48).trim() || 'cod';
    const cleanTrxId = rawOrder.trxId ? sanitizePlainText(String(rawOrder.trxId), 80).trim() : '';
    if (paymentMethod !== 'cod' && paymentMethod !== 'zinipay' && !cleanTrxId) {
      return res.status(400).json({
        ok: false,
        code: 'TRX_ID_REQUIRED',
        error: 'Transaction ID (TrxID) is required for digital payment methods.'
      });
    }

    // Authoritative catalog & stock verification
    const catalog: Product[] =
      Array.isArray(db.custom_products) && db.custom_products.length > 0 ? db.custom_products : PRODUCTS;

    const requestedQtyByProduct = new Map<string, number>();
    const validatedItems: OrderItem[] = [];
    let computedRawSubtotal = 0;
    let computedBulkDiscount = 0;

    for (const rawItem of rawOrder.items) {
      const productId = sanitizePlainText(String(rawItem?.productId || ''), 80).trim();
      const qty = Math.floor(Number(rawItem?.quantity));
      if (!productId || !Number.isFinite(qty) || qty < 1 || qty > 500) {
        return res.status(400).json({ ok: false, error: 'Invalid item quantity or product ID.' });
      }

      const prod = catalog.find((p) => p.id === productId);
      if (!prod || prod.status === 'draft' || prod.status === 'archived') {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_PRODUCT',
          error: `Product "${rawItem?.name || productId}" is unavailable.`
        });
      }

      // Resolve authoritative unit price (matching variant if applicable, otherwise base product price)
      let authoritativeUnitPrice = Number(prod.price) || 0;
      if (Array.isArray(prod.variants) && prod.variants.length > 0) {
        const matchedVariant = prod.variants.find((v) => {
          const opts = Object.values(v.options || {}).map((val) => String(val).toLowerCase());
          const colorMatch = rawItem.color ? opts.includes(String(rawItem.color).toLowerCase()) : true;
          const sizeMatch = rawItem.size ? opts.includes(String(rawItem.size).toLowerCase()) : true;
          return (rawItem.color || rawItem.size) && colorMatch && sizeMatch;
        });
        if (matchedVariant && Number(matchedVariant.price) > 0) {
          authoritativeUnitPrice = Number(matchedVariant.price);
        }
      }

      const bulkCalc = calculateItemBulkPricing(prod, qty, authoritativeUnitPrice);
      computedRawSubtotal += bulkCalc.originalLineTotal;
      computedBulkDiscount += bulkCalc.savings;

      validatedItems.push({
        productId: prod.id,
        name: prod.name,
        image: prod.images?.[0] || rawItem.image || '',
        price: bulkCalc.discountedUnitPrice,
        originalUnitPrice: authoritativeUnitPrice,
        bulkDiscountPercent: bulkCalc.discountPercent > 0 ? bulkCalc.discountPercent : undefined,
        bulkSavings: bulkCalc.savings > 0 ? bulkCalc.savings : undefined,
        quantity: qty,
        color: rawItem.color ? sanitizePlainText(String(rawItem.color), 60) : undefined,
        size: rawItem.size ? sanitizePlainText(String(rawItem.size), 60) : undefined
      });

      requestedQtyByProduct.set(prod.id, (requestedQtyByProduct.get(prod.id) || 0) + qty);
    }

    // Check aggregated inventory across all items
    for (const [productId, totalQty] of requestedQtyByProduct.entries()) {
      const prod = catalog.find((p) => p.id === productId)!;
      const effectiveStock =
        typeof db.product_stock_ledger[productId] === 'number'
          ? db.product_stock_ledger[productId]
          : Number(prod.stockCount ?? 25);

      if (!prod.continueSellingWhenOutOfStock && (!prod.inStock || effectiveStock < totalQty)) {
        return res.status(409).json({
          ok: false,
          code: 'INSUFFICIENT_STOCK',
          error: `Insufficient stock for "${prod.name}". Only ${effectiveStock} unit(s) available.`
        });
      }
    }

    const computedSubtotal = Math.max(0, computedRawSubtotal - computedBulkDiscount);

    // Server-side coupon validation
    let computedDiscount = 0;
    let verifiedCouponCode: string | undefined;
    const rawCouponCode = rawOrder.couponCode ? sanitizePlainText(String(rawOrder.couponCode), 50).trim() : '';
    if (rawCouponCode) {
      const activeCoupons =
        Array.isArray(db.custom_coupons) && db.custom_coupons.length > 0
          ? db.custom_coupons
          : VALID_COUPONS;
      const matchedCoupon = activeCoupons.find(
        (c) => c.code.toUpperCase() === rawCouponCode.toUpperCase()
      );
      if (!matchedCoupon) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_COUPON',
          error: `Invalid coupon code "${rawCouponCode}".`
        });
      }
      const todayIso = new Date().toISOString().split('T')[0];
      if (
        matchedCoupon.status === 'expired' ||
        (matchedCoupon.expiryDate && matchedCoupon.expiryDate < todayIso)
      ) {
        return res.status(400).json({
          ok: false,
          code: 'COUPON_EXPIRED',
          error: `Coupon "${matchedCoupon.code}" has expired.`
        });
      }
      if (computedSubtotal < matchedCoupon.minSpend) {
        return res.status(400).json({
          ok: false,
          code: 'COUPON_MIN_SPEND',
          error: `Coupon "${matchedCoupon.code}" requires a minimum spend of ৳${matchedCoupon.minSpend}.`
        });
      }
      verifiedCouponCode = matchedCoupon.code;
      computedDiscount =
        matchedCoupon.discountType === 'percentage'
          ? Math.round((computedSubtotal * matchedCoupon.amount) / 100)
          : Math.min(computedSubtotal, matchedCoupon.amount);
    }

    const freeThreshold =
      typeof db.store_settings?.freeShippingThreshold === 'number' &&
      db.store_settings.freeShippingThreshold >= 0
        ? db.store_settings.freeShippingThreshold
        : STORE_SETTINGS.freeDeliveryThreshold;
    const insideDhakaFee =
      typeof db.store_settings?.deliveryInsideDhaka === 'number' &&
      db.store_settings.deliveryInsideDhaka >= 0
        ? db.store_settings.deliveryInsideDhaka
        : STORE_SETTINGS.deliveryInsideDhaka;
    const dhakaSuburbsFee =
      typeof db.store_settings?.deliveryDhakaSuburbs === 'number' &&
      db.store_settings.deliveryDhakaSuburbs >= 0
        ? db.store_settings.deliveryDhakaSuburbs
        : STORE_SETTINGS.deliveryDhakaSuburbs;
    const outsideDhakaFee =
      typeof db.store_settings?.deliveryOutsideDhaka === 'number' &&
      db.store_settings.deliveryOutsideDhaka >= 0
        ? db.store_settings.deliveryOutsideDhaka
        : STORE_SETTINGS.deliveryOutsideDhaka;

    const isFreeDelivery = computedSubtotal >= freeThreshold;
    const computedDeliveryCharge = isFreeDelivery
      ? 0
      : cityDivision === 'Inside Dhaka'
      ? insideDhakaFee
      : cityDivision === 'Dhaka Suburbs'
      ? dhakaSuburbsFee
      : outsideDhakaFee;

    const computedTotal = Math.max(0, computedSubtotal - computedDiscount + computedDeliveryCharge);

    // Reject client-side price / delivery fee / discount manipulation
    if (
      (rawOrder.subtotal !== undefined && Math.abs(Number(rawOrder.subtotal) - computedSubtotal) > 1) ||
      (rawOrder.deliveryCharge !== undefined &&
        Math.abs(Number(rawOrder.deliveryCharge) - computedDeliveryCharge) > 1) ||
      (rawOrder.discount !== undefined && Math.abs(Number(rawOrder.discount) - computedDiscount) > 1) ||
      (rawOrder.total !== undefined && Math.abs(Number(rawOrder.total) - computedTotal) > 1)
    ) {
      return res.status(400).json({
        ok: false,
        code: 'PRICE_TAMPER_REJECTED',
        error: 'Order pricing, discount, or delivery fee mismatch detected. Please review your order and try again.'
      });
    }

    // Bind customerId STRICTLY from authenticated server session (never trust client-supplied customerId!)
    const authenticatedCustomer = auth.customer;
    const authenticatedCustomerId = authenticatedCustomer ? authenticatedCustomer.id : undefined;

    const persistedOrder: Order = {
      ...rawOrder,
      id: cleanOrderId,
      clientRequestId: cleanClientRequestId,
      createdAt: rawOrder.createdAt || new Date().toISOString(),
      customerName: recipientName,
      phone: mobileCheck.local,
      customerEmail: recipientEmail,
      address: recipientAddress,
      cityDivision,
      district: zoneValidation.resolvedDistrict,
      items: validatedItems,
      rawSubtotal: computedBulkDiscount > 0 ? computedRawSubtotal : undefined,
      bulkDiscount: computedBulkDiscount > 0 ? computedBulkDiscount : undefined,
      subtotal: computedSubtotal,
      discount: computedDiscount,
      couponCode: verifiedCouponCode,
      deliveryCharge: computedDeliveryCharge,
      total: computedTotal,
      paymentMethod,
      paymentStatus: 'unpaid',
      trxId: cleanTrxId || undefined,
      status: 'pending',
      customerId: authenticatedCustomerId,
      customerType: authenticatedCustomer ? 'registered' : 'guest',
      registeredCustomerName: authenticatedCustomer ? authenticatedCustomer.fullName : undefined,
      registeredCustomerEmail: authenticatedCustomer ? authenticatedCustomer.email : undefined,
      registeredCustomerMobile: authenticatedCustomer ? authenticatedCustomer.mobileLocal : undefined
    };

    // Atomic stock deduction
    for (const [productId, totalQty] of requestedQtyByProduct.entries()) {
      const prodIdx = Array.isArray(db.custom_products)
        ? db.custom_products.findIndex((p) => p.id === productId)
        : -1;
      const baseProd = prodIdx >= 0 ? db.custom_products![prodIdx] : catalog.find((p) => p.id === productId);
      const currentStock =
        typeof db.product_stock_ledger[productId] === 'number'
          ? db.product_stock_ledger[productId]
          : Number(baseProd?.stockCount ?? 25);
      const nextStock = Math.max(0, currentStock - totalQty);
      db.product_stock_ledger[productId] = nextStock;
      if (prodIdx >= 0 && db.custom_products) {
        db.custom_products[prodIdx] = {
          ...db.custom_products[prodIdx],
          stockCount: nextStock,
          inStock: nextStock > 0,
          soldCount: (db.custom_products[prodIdx].soldCount || 0) + totalQty
        };
      }
    }
    if (!db.processed_order_stock_ids.includes(persistedOrder.id)) {
      db.processed_order_stock_ids.push(persistedOrder.id);
    }

    db.store_orders.unshift(persistedOrder);

    // Record initial pending manual payment transaction for non-COD manual checkouts (zinipay creates its gateway transaction on /initiate)
    if (paymentMethod !== 'cod' && paymentMethod !== 'zinipay') {
      ensurePaymentCollections(db);
      const { id: payTxId, internalTransactionId } = generatePaymentTransactionIds();
      const nowIso = new Date().toISOString();
      const rawIdem = `order_${cleanClientRequestId || persistedOrder.id}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
      const idemCheck = sanitizeIdempotencyKey(rawIdem.slice(0, 120));
      createPaymentTransaction(
        {
          id: payTxId,
          internalTransactionId,
          orderId: persistedOrder.id,
          provider: 'manual',
          amount: persistedOrder.total,
          currency: 'BDT',
          paymentMethod: sanitizePaymentMethodLabel(paymentMethod),
          status: 'pending',
          providerTransactionId: null,
          providerReference: cleanTrxId || null,
          paymentUrl: null,
          idempotencyKey: idemCheck.valid ? idemCheck.value : null,
          failureReason: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          expiresAt: null,
          verifiedAt: null
        },
        db
      );
    }

    if (authenticatedCustomerId) {
      appendCustomerActivity(db, {
        customerId: authenticatedCustomerId,
        eventType: 'order_placed',
        description: `Placed order #${persistedOrder.id} (৳${persistedOrder.total})`,
        ipAddress: getClientIp(req)
      });
    }
    writeDb(db);

    const notifyEmail = persistedOrder.customerEmail || authenticatedCustomer?.email;
    if (notifyEmail) {
      await sendCustomerOrderConfirmationEmail({
        toEmail: notifyEmail,
        order: persistedOrder
      }).catch(() => {});
    }

    return res.status(201).json({
      ok: true,
      order: persistedOrder,
      orderPaymentToken: signOrderPaymentCapabilityToken(persistedOrder)
    });
  });

  // Cancel Own Order (Ownership enforced)
  app.post('/api/customer/orders/:orderId/cancel', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const orderId = String(req.params.orderId || '');
    const reason =
      sanitizePlainText(req.body?.reason || 'Cancelled by customer', 300) ||
      'Cancelled by customer';

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const order = db.store_orders.find((o) => o.id === orderId);

    if (!order || order.customerId !== customerId) {
      return res.status(404).json({ ok: false, error: 'Order not found.' });
    }

    if (order.status !== 'pending' && order.status !== 'confirmed') {
      return res.status(400).json({
        ok: false,
        error: `Orders in "${order.status}" status can no longer be cancelled directly.`
      });
    }

    const nowIso = new Date().toISOString();
    order.status = 'cancelled';
    order.timeline = [
      ...(order.timeline || []),
      {
        status: 'cancelled',
        title: 'Order Cancelled',
        description: `Cancelled by customer. Reason: ${reason}`,
        timestamp: nowIso,
        completed: true
      }
    ];

    db.customer_cancellations.unshift({
      id: `can-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      orderId: order.id,
      reason,
      refundStatus: order.paymentStatus === 'paid' ? 'pending' : 'not_required',
      orderTotal: order.total,
      createdAt: nowIso
    });

    appendCustomerActivity(db, {
      customerId,
      eventType: 'order_cancelled',
      description: `Cancelled order #${order.id} (${reason})`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.json({
      ok: true,
      order,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Request Return (Ownership enforced, eligible only if delivered)
  app.post('/api/customer/returns', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const orderId = String(req.body?.orderId || '');
    const reason = sanitizePlainText(req.body?.reason || '', 200);
    const details = sanitizePlainText(req.body?.details || '', 1000);

    if (!orderId || !reason) {
      return res.status(400).json({ ok: false, error: 'Order ID and return reason are required.' });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const order = db.store_orders.find((o) => o.id === orderId);

    if (!order || order.customerId !== customerId) {
      return res.status(404).json({ ok: false, error: 'Order not found.' });
    }
    if (order.status !== 'delivered') {
      return res.status(400).json({
        ok: false,
        error: 'Return requests can only be submitted for delivered orders.'
      });
    }
    if (db.customer_returns.some((r) => r.orderId === orderId && r.customerId === customerId)) {
      return res.status(409).json({
        ok: false,
        error: 'A return request already exists for this order.'
      });
    }

    const nowIso = new Date().toISOString();
    db.customer_returns.unshift({
      id: `ret-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId,
      orderId,
      reason,
      details,
      refundAmount: order.total,
      status: 'requested',
      createdAt: nowIso,
      updatedAt: nowIso
    });
    order.isReturned = true;
    order.returnReason = reason;

    appendCustomerActivity(db, {
      customerId,
      eventType: 'return_requested',
      description: `Submitted return request for order #${orderId}`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // Submit Product Review (Enters pending moderation, server-verified order eligibility)
  app.post('/api/customer/reviews', requireCustomerAuth, (req, res) => {
    const customerId = String((req as any).authenticatedCustomerId);
    const requestedOrderId = String(req.body?.orderId || '').trim();
    const productId = String(req.body?.productId || '').trim();
    const rawRating = Number(req.body?.rating);
    const comment = sanitizePlainText(req.body?.comment || '', 1000).trim();

    if (!productId || !Number.isInteger(rawRating) || rawRating < 1 || rawRating > 5) {
      return res.status(400).json({
        ok: false,
        error: 'Product ID and a valid star rating (1 to 5) are required.'
      });
    }
    if (comment.length < 10) {
      return res.status(400).json({
        ok: false,
        error: 'Review comment must be at least 10 characters long.'
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === customerId)!;
    const product = (db.custom_products || []).find((p) => p.id === productId || p.slug === productId);
    const resolvedProductId = product?.id || productId;

    if (
      db.customer_reviews.some(
        (r) => r.customerId === customerId && r.productId === resolvedProductId
      )
    ) {
      return res.status(409).json({
        ok: false,
        code: 'DUPLICATE_REVIEW',
        error: 'You have already submitted a review for this product. You can edit it from the product page.'
      });
    }

    let verifiedPurchase = false;
    let resolvedOrderId = '';
    let resolvedProductName = product?.name || '';
    let resolvedProductImage = Array.isArray(product?.images) ? product?.images[0] : undefined;

    if (requestedOrderId) {
      const order = db.store_orders.find((o) => o.id === requestedOrderId);
      if (!order || order.customerId !== customerId) {
        return res.status(404).json({ ok: false, error: 'Order not found.' });
      }
      if (order.status !== 'delivered') {
        return res.status(400).json({
          ok: false,
          error: 'Verified purchase reviews are linked once your order has been delivered.'
        });
      }
      const orderItem = order.items.find((it) => it.productId === resolvedProductId);
      if (!orderItem) {
        return res.status(400).json({ ok: false, error: 'Product was not found in this order.' });
      }
      verifiedPurchase = true;
      resolvedOrderId = order.id;
      resolvedProductName = resolvedProductName || orderItem.name;
      resolvedProductImage = resolvedProductImage || orderItem.image;
    } else {
      const purchaseCheck = checkCustomerDeliveredPurchase(db, customerId, resolvedProductId);
      verifiedPurchase = purchaseCheck.verifiedPurchase;
      resolvedOrderId = purchaseCheck.deliveredOrderId || '';
    }

    if (!resolvedProductName) {
      return res.status(404).json({ ok: false, error: 'Product not found.' });
    }

    db.customer_reviews.unshift({
      id: `rev-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      customerId,
      customerName: customer.fullName,
      orderId: resolvedOrderId,
      productId: resolvedProductId,
      productName: resolvedProductName,
      productImage: resolvedProductImage,
      rating: rawRating,
      comment,
      verifiedPurchase,
      status: 'pending',
      helpfulCount: 0,
      helpfulVoterIds: [],
      createdAt: new Date().toISOString()
    });

    recalculateProductRatingStats(db, resolvedProductId);

    appendCustomerActivity(db, {
      customerId,
      eventType: 'review_submitted',
      description: `Submitted ${rawRating}-star review for ${resolvedProductName} (pending moderation)`,
      ipAddress: getClientIp(req)
    });
    writeDb(db);
    if (onReviewsMutated) onReviewsMutated();

    return res.status(201).json({
      ok: true,
      message: 'Thank you! Your review has been submitted and is pending admin approval.',
      snapshot: buildCustomerPortalSnapshot(db, customer)
    });
  });

  // =========================================================================
  // 3. STORE ORDERS ADMIN & SCOPED CUSTOMER SYNC
  // =========================================================================
  app.get('/api/admin/orders', (req, res) => {
    const { role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && role !== 'order_manager' && role !== 'finance_manager' && role !== 'product_manager') {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to view all orders.`
      });
    }
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      orders: db.store_orders
    });
  });

  app.get('/api/orders', (req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');

    const adminSess = resolveAdminSession(req);
    if (adminSess) {
      const { role, permissions } = getRequestActor(req);
      if (role !== 'super_admin' && role !== 'order_manager' && role !== 'finance_manager' && role !== 'product_manager') {
        return res.status(403).json({
          ok: false,
          error: `Role "${permissions.label}" is not authorized to list all orders.`
        });
      }
      return res.json({
        ok: true,
        orders: db.store_orders
      });
    }

    const auth = resolveAuthenticatedCustomer(req);
    if (!auth.customer) {
      return res.status(auth.errorStatus || 401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error: auth.errorMessage || 'Authentication required to view order history.'
      });
    }

    return res.json({
      ok: true,
      orders: db.store_orders.filter((o) => o.customerId === auth.customer!.id)
    });
  });

  app.patch('/api/admin/orders/:id/status', (req, res) => {
    const { permissions } = getRequestActor(req);
    if (!permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update order statuses.`
      });
    }
    const orderId = String(req.params.id || '');
    const newStatus = String(req.body?.status || '') as OrderStatus;
    const validStatuses: OrderStatus[] = [
      'pending',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled'
    ];
    if (!validStatuses.includes(newStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid order status.' });
    }

    const db = readDb();
    const order = db.store_orders.find((o) => o.id === orderId);
    if (!order) {
      return res.json({ ok: true, updated: false });
    }

    order.status = newStatus;
    if (Array.isArray(order.timeline)) {
      order.timeline = order.timeline.map((step) =>
        step.status === newStatus ? { ...step, completed: true, timestamp: 'Updated Just Now' } : step
      );
    }
    if (newStatus === 'delivered' && !order.deliveredAt) {
      order.deliveredAt = new Date().toISOString();
    }
    writeDb(db);
    return res.json({ ok: true, updated: true, order });
  });

  app.put('/api/admin/orders/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to update orders.`
      });
    }
    const orderId = String(req.params.id || '').trim();
    const db = readDb();
    const orderIndex = db.store_orders.findIndex((o) => o.id === orderId);
    if (orderIndex < 0) {
      return res.status(404).json({ ok: false, error: 'Order not found.' });
    }

    const existing = db.store_orders[orderIndex];
    const body = (req.body || {}) as Partial<Order> & {
      courierName?: string;
      trackingNumber?: string;
      archived?: boolean;
      tags?: string[];
      notes?: string;
    };

    const validStatuses: OrderStatus[] = [
      'pending',
      'confirmed',
      'processing',
      'shipped',
      'delivered',
      'cancelled'
    ];
    const nextStatus =
      body.status !== undefined ? (String(body.status) as OrderStatus) : existing.status;
    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid order status.' });
    }

    const validPayStatuses = ['unpaid', 'paid', 'partial'] as const;
    const nextPayStatus =
      body.paymentStatus !== undefined
        ? (String(body.paymentStatus) as Order['paymentStatus'])
        : existing.paymentStatus;
    if (!validPayStatuses.includes(nextPayStatus as 'unpaid' | 'paid' | 'partial')) {
      return res.status(400).json({ ok: false, error: 'Invalid payment status.' });
    }

    const wasCancelled = existing.status === 'cancelled';
    const isNowCancelled = nextStatus === 'cancelled';

    // Reconcile stock ledger if cancellation state changed
    if (!wasCancelled && isNowCancelled && !db.restored_order_stock_ids.includes(existing.id)) {
      for (const item of existing.items || []) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (!qty || !item.productId) continue;
        const prodIdx = Array.isArray(db.custom_products)
          ? db.custom_products.findIndex((p) => p.id === item.productId)
          : -1;
        const currentStock =
          typeof db.product_stock_ledger[item.productId] === 'number'
            ? db.product_stock_ledger[item.productId]
            : Number(prodIdx >= 0 ? db.custom_products![prodIdx].stockCount ?? 0 : 0);
        const nextStock = currentStock + qty;
        db.product_stock_ledger[item.productId] = nextStock;
        if (prodIdx >= 0 && db.custom_products) {
          db.custom_products[prodIdx] = {
            ...db.custom_products[prodIdx],
            stockCount: nextStock,
            inStock: nextStock > 0
          };
        }
      }
      db.restored_order_stock_ids.push(existing.id);
    } else if (wasCancelled && !isNowCancelled) {
      db.restored_order_stock_ids = db.restored_order_stock_ids.filter((id) => id !== existing.id);
      for (const item of existing.items || []) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (!qty || !item.productId) continue;
        const prodIdx = Array.isArray(db.custom_products)
          ? db.custom_products.findIndex((p) => p.id === item.productId)
          : -1;
        const currentStock =
          typeof db.product_stock_ledger[item.productId] === 'number'
            ? db.product_stock_ledger[item.productId]
            : Number(prodIdx >= 0 ? db.custom_products![prodIdx].stockCount ?? 0 : 0);
        const nextStock = Math.max(0, currentStock - qty);
        db.product_stock_ledger[item.productId] = nextStock;
        if (prodIdx >= 0 && db.custom_products) {
          db.custom_products[prodIdx] = {
            ...db.custom_products[prodIdx],
            stockCount: nextStock,
            inStock: nextStock > 0
          };
        }
      }
    }

    const updatedOrder: Order = {
      ...existing,
      status: nextStatus,
      paymentStatus: nextPayStatus,
      courierName:
        body.courierName !== undefined
          ? sanitizePlainText(String(body.courierName), 80)
          : existing.courierName,
      trackingNumber:
        body.trackingNumber !== undefined
          ? sanitizePlainText(String(body.trackingNumber), 120)
          : existing.trackingNumber,
      archived: body.archived !== undefined ? Boolean(body.archived) : existing.archived,
      tags: Array.isArray(body.tags)
        ? body.tags.map((t) => sanitizePlainText(String(t), 40)).filter(Boolean)
        : existing.tags,
      notes:
        body.notes !== undefined ? sanitizePlainText(String(body.notes), 1000) : existing.notes,
      timeline: Array.isArray(body.timeline)
        ? body.timeline
        : Array.isArray(existing.timeline)
        ? existing.timeline.map((step) =>
            step.status === nextStatus ? { ...step, completed: true, timestamp: 'Updated Just Now' } : step
          )
        : existing.timeline,
      deliveredAt:
        nextStatus === 'delivered' && !existing.deliveredAt
          ? new Date().toISOString()
          : existing.deliveredAt
    };

    db.store_orders[orderIndex] = updatedOrder;
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Updated order ${orderId}`,
      category: 'order',
      status: 'success',
      details: `status=${updatedOrder.status}, paymentStatus=${updatedOrder.paymentStatus}, courier=${updatedOrder.courierName || '-'}, tracking=${updatedOrder.trackingNumber || '-'}`
    });
    writeDb(db);
    return res.json({ ok: true, order: updatedOrder });
  });

  // POS Sale Endpoint: Creates real store order and atomically deducts inventory
  app.post('/api/admin/pos/orders', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (!permissions.canManageOrders && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to complete POS sales.`
      });
    }

    const body = (req.body || {}) as {
      customerName?: string;
      phone?: string;
      paymentMethod?: 'cash' | 'bkash' | 'nagad' | 'cod';
      discount?: number;
      notes?: string;
      items?: Array<{ productId: string; quantity: number; color?: string; size?: string }>;
    };

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return res.status(400).json({ ok: false, error: 'POS cart cannot be empty.' });
    }

    const db = readDb();
    const catalog: Product[] =
      Array.isArray(db.custom_products) && db.custom_products.length > 0 ? db.custom_products : PRODUCTS;

    const qtyByProduct = new Map<string, number>();
    const validatedItems: OrderItem[] = [];
    let subtotal = 0;

    for (const rawItem of body.items) {
      const productId = sanitizePlainText(String(rawItem?.productId || ''), 80).trim();
      const qty = Math.floor(Number(rawItem?.quantity));
      if (!productId || !Number.isFinite(qty) || qty < 1 || qty > 500) {
        return res.status(400).json({ ok: false, error: 'Invalid POS item quantity or product ID.' });
      }
      const prod = catalog.find((p) => p.id === productId);
      if (!prod) {
        return res.status(404).json({ ok: false, error: `Product "${productId}" not found.` });
      }
      const unitPrice = Math.max(0, Number(prod.price) || 0);
      subtotal += unitPrice * qty;
      validatedItems.push({
        productId: prod.id,
        name: prod.name,
        image: prod.images?.[0] || '',
        price: unitPrice,
        quantity: qty,
        color: rawItem.color ? sanitizePlainText(String(rawItem.color), 60) : undefined,
        size: rawItem.size ? sanitizePlainText(String(rawItem.size), 60) : undefined
      });
      qtyByProduct.set(prod.id, (qtyByProduct.get(prod.id) || 0) + qty);
    }

    for (const [productId, totalQty] of qtyByProduct.entries()) {
      const prod = catalog.find((p) => p.id === productId)!;
      const effectiveStock =
        typeof db.product_stock_ledger[productId] === 'number'
          ? db.product_stock_ledger[productId]
          : Number(prod.stockCount ?? 25);
      if (!prod.continueSellingWhenOutOfStock && effectiveStock < totalQty) {
        return res.status(409).json({
          ok: false,
          error: `Insufficient stock for "${prod.name}". Only ${effectiveStock} unit(s) available.`
        });
      }
    }

    const discount = Math.min(subtotal, Math.max(0, Math.round(Number(body.discount) || 0)));
    const total = Math.max(0, subtotal - discount);
    const nowIso = new Date().toISOString();
    const orderPrefix = db.store_settings?.orderPrefix || 'BX-';
    const cleanOrderId = `${orderPrefix}POS-${Date.now().toString().slice(-6)}`;
    const rawMethod = body.paymentMethod === 'bkash' || body.paymentMethod === 'nagad' ? body.paymentMethod : 'cod';

    const phoneInput = sanitizePlainText(String(body.phone || '01700000000'), 24).trim();
    const customerName = sanitizePlainText(String(body.customerName || 'Walk-in POS Customer'), 80).trim() || 'Walk-in POS Customer';

    const newPosOrder: Order = {
      id: cleanOrderId,
      createdAt: nowIso,
      customerName,
      phone: phoneInput,
      address: 'In-Store / Counter Pickup (POS)',
      cityDivision: 'Inside Dhaka',
      district: 'Dhaka',
      items: validatedItems,
      subtotal,
      discount,
      deliveryCharge: 0,
      total,
      paymentMethod: rawMethod,
      paymentStatus: 'paid',
      status: 'delivered',
      deliveredAt: nowIso,
      salesChannel: 'Point of Sale (POS)',
      notes: body.notes
        ? sanitizePlainText(body.notes, 300)
        : `POS Counter Sale (${body.paymentMethod === 'cash' ? 'Cash' : rawMethod.toUpperCase()})`,
      customerType: 'guest',
      timeline: [
        { status: 'pending', title: 'POS Checkout Started', label: 'POS Checkout Started', description: 'POS order created at counter', completed: true, timestamp: 'POS Counter' },
        { status: 'confirmed', title: 'Payment Received', label: 'Payment Received', description: 'Payment collected at counter', completed: true, timestamp: 'POS Counter' },
        { status: 'processing', title: 'Packed at Counter', label: 'Packed at Counter', description: 'Items verified and packaged', completed: true, timestamp: 'POS Counter' },
        { status: 'shipped', title: 'Handed Over', label: 'Handed Over', description: 'Direct counter hand-off', completed: true, timestamp: 'POS Counter' },
        { status: 'delivered', title: 'Completed (In-Store)', label: 'Completed (In-Store)', description: 'Customer received purchase', completed: true, timestamp: nowIso }
      ]
    };

    const updatedStockByProductId: Record<string, number> = {};
    for (const [productId, totalQty] of qtyByProduct.entries()) {
      const prodIdx = Array.isArray(db.custom_products)
        ? db.custom_products.findIndex((p) => p.id === productId)
        : -1;
      const baseProd = prodIdx >= 0 ? db.custom_products![prodIdx] : catalog.find((p) => p.id === productId);
      const currentStock =
        typeof db.product_stock_ledger[productId] === 'number'
          ? db.product_stock_ledger[productId]
          : Number(baseProd?.stockCount ?? 25);
      const nextStock = Math.max(0, currentStock - totalQty);
      db.product_stock_ledger[productId] = nextStock;
      updatedStockByProductId[productId] = nextStock;
      if (prodIdx >= 0 && db.custom_products) {
        db.custom_products[prodIdx] = {
          ...db.custom_products[prodIdx],
          stockCount: nextStock,
          inStock: nextStock > 0,
          soldCount: (db.custom_products[prodIdx].soldCount || 0) + totalQty
        };
      }
    }

    if (!db.processed_order_stock_ids.includes(newPosOrder.id)) {
      db.processed_order_stock_ids.push(newPosOrder.id);
    }
    db.store_orders.unshift(newPosOrder);
    appendAuditLog(db, {
      actor,
      actorRole: role,
      action: `Completed POS sale ${newPosOrder.id}`,
      category: 'order',
      status: 'success',
      details: `Total ৳${newPosOrder.total}, items: ${validatedItems.length}, payment: ${body.paymentMethod || 'cash'}`
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      order: newPosOrder,
      updatedStockByProductId
    });
  });

  // =========================================================================
  // 4. SHOP ADMIN PANEL – CUSTOMER MANAGEMENT APIs (RBAC + AUDIT LOGGED)
  // =========================================================================

  // Analytics & Dashboard KPIs
  app.get('/api/admin/customers/analytics', (req, res) => {
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const db = readDb();
    const analytics = computeAdminCustomerAnalytics(db, startDate, endDate);
    const emailStatus = getEmailTransportStatus();
    return res.json({
      ok: true,
      analytics,
      emailConfigured: emailStatus.configured,
      emailProvider: emailStatus.activeProvider,
      smsOtpConfigured: Boolean(process.env.SMS_API_KEY?.trim())
    });
  });

  // Searchable, sortable, paginated customer list
  app.get('/api/admin/customers', (req, res) => {
    const db = readDb();
    const q = String(req.query.q || '').trim().toLowerCase();
    const segment = String(req.query.segment || 'all').toLowerCase();
    const verification = String(req.query.verification || 'all').toLowerCase();
    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const districtFilter = String(req.query.district || 'all').trim().toLowerCase();
    const minOrders = req.query.minOrders !== undefined && req.query.minOrders !== '' ? Number(req.query.minOrders) : null;
    const minSpent = req.query.minSpent !== undefined && req.query.minSpent !== '' ? Number(req.query.minSpent) : null;
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : '';
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : '';
    const sortBy = String(req.query.sortBy || 'createdAt');
    const sortDir = String(req.query.sortDir || 'desc') === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));

    let list = db.customers.map((c) => toAdminCustomerListItem(db, c));

    // Segment filters (from sidebar submenus)
    if (segment === 'verified') list = list.filter((c) => c.isVerified && c.status !== 'archived');
    else if (segment === 'unverified') list = list.filter((c) => !c.isVerified && c.status !== 'archived');
    else if (segment === 'active') list = list.filter((c) => c.status === 'active');
    else if (segment === 'suspended') list = list.filter((c) => c.status === 'suspended');
    else if (segment === 'archived') list = list.filter((c) => c.status === 'archived');
    else list = list.filter((c) => c.status !== 'archived');

    if (verification === 'verified') list = list.filter((c) => c.isVerified);
    if (verification === 'unverified') list = list.filter((c) => !c.isVerified);

    if (statusFilter !== 'all') {
      list = list.filter((c) => c.status === statusFilter);
    }
    if (districtFilter && districtFilter !== 'all') {
      list = list.filter((c) => (c.district || '').toLowerCase() === districtFilter);
    }
    if (minOrders !== null && !Number.isNaN(minOrders)) {
      list = list.filter((c) => c.totalOrders >= minOrders);
    }
    if (minSpent !== null && !Number.isNaN(minSpent)) {
      list = list.filter((c) => c.totalPurchaseValue >= minSpent);
    }
    if (dateFrom) {
      const fromMs = new Date(dateFrom).getTime();
      if (!Number.isNaN(fromMs)) {
        list = list.filter((c) => new Date(c.createdAt).getTime() >= fromMs);
      }
    }
    if (dateTo) {
      const toMs = new Date(dateTo).getTime() + 86_399_999;
      if (!Number.isNaN(toMs)) {
        list = list.filter((c) => new Date(c.createdAt).getTime() <= toMs);
      }
    }
    if (q) {
      list = list.filter(
        (c) =>
          c.id.toLowerCase().includes(q) ||
          c.fullName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          c.mobileLocal.toLowerCase().includes(q) ||
          (c.district || '').toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'fullName') return a.fullName.localeCompare(b.fullName) * sortDir;
      if (sortBy === 'totalOrders') return (a.totalOrders - b.totalOrders) * sortDir;
      if (sortBy === 'totalPurchaseValue') return (a.totalPurchaseValue - b.totalPurchaseValue) * sortDir;
      if (sortBy === 'lastLoginAt') {
        const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
        const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
        return (ta - tb) * sortDir;
      }
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * sortDir;
    });

    const total = list.length;
    const startIdx = (page - 1) * limit;
    const paged = list.slice(startIdx, startIdx + limit);
    const availableDistricts = Array.from(
      new Set(db.customers.map((c) => c.district).filter(Boolean))
    ).sort();

    return res.json({
      ok: true,
      customers: paged,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      availableDistricts
    });
  });

  // Authorized Admin Sanitized Export (NEVER exports passwords, tokens, OTPs, payment credentials)
  app.get('/api/admin/customers/export', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && role !== 'order_manager' && role !== 'finance_manager') {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to export customer records.`
      });
    }

    const db = readDb();
    const segment = String(req.query.segment || 'all').toLowerCase();
    let list = db.customers.map((c) => toAdminCustomerListItem(db, c));
    if (segment === 'verified') list = list.filter((c) => c.isVerified && c.status !== 'archived');
    else if (segment === 'unverified') list = list.filter((c) => !c.isVerified && c.status !== 'archived');
    else if (segment === 'active') list = list.filter((c) => c.status === 'active');
    else if (segment === 'suspended') list = list.filter((c) => c.status === 'suspended');

    const rows = list.map((c) => ({
      CustomerID: c.id,
      FullName: c.fullName,
      MobileNumber: c.mobile,
      EmailAddress: c.email,
      District: c.district,
      RegistrationDate: c.createdAt,
      VerificationStatus: c.isVerified ? 'Verified' : 'Unverified',
      AccountStatus: c.status,
      TotalOrders: c.totalOrders,
      TotalPurchaseValueBDT: c.totalPurchaseValue,
      LastLogin: c.lastLoginAt || 'Never'
    }));

    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: 'BULK_EXPORT',
      action: 'EXPORT_CUSTOMERS',
      details: `Exported ${rows.length} sanitized customer rows (segment: ${segment})`
    });
    writeDb(db);

    return res.json({ ok: true, rows });
  });

  // Global Customer Activity & Admin Audit Log
  app.get('/api/admin/customers/activity', (req, res) => {
    const db = readDb();
    const q = String(req.query.q || '').trim().toLowerCase();
    const customerMap = new Map(db.customers.map((c) => [c.id, c]));

    let activities = db.customer_activity_logs.slice(0, 250).map((act) => {
      const cust = customerMap.get(act.customerId);
      return {
        ...act,
        customerName: cust?.fullName || 'Deleted/Unknown',
        customerEmail: cust?.email || ''
      };
    });

    let audits = db.customer_audit_logs.slice(0, 250);

    if (q) {
      activities = activities.filter(
        (a) =>
          a.customerId.toLowerCase().includes(q) ||
          a.customerName.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.eventType.toLowerCase().includes(q)
      );
      audits = audits.filter(
        (a) =>
          a.customerId.toLowerCase().includes(q) ||
          a.adminName.toLowerCase().includes(q) ||
          a.action.toLowerCase().includes(q) ||
          a.details.toLowerCase().includes(q)
      );
    }

    return res.json({
      ok: true,
      activities,
      audits
    });
  });

  // Individual Customer Detail (All 8 Tabs)
  app.get('/api/admin/customers/:id', (req, res) => {
    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }
    return res.json({
      ok: true,
      detail: buildAdminCustomerDetail(db, customer)
    });
  });

  // Admin Edit Permitted Customer Info (Never password / OTP / silent verification flip)
  app.patch('/api/admin/customers/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && role !== 'order_manager') {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" cannot modify customer profiles.`
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    const body = req.body || {};
    const changes: string[] = [];

    if (body.fullName !== undefined) {
      const fn = stripHeaderInjection(sanitizePlainText(body.fullName, 120), 120);
      if (fn.length < 2) return res.status(400).json({ ok: false, error: 'Invalid full name.' });
      if (fn !== customer.fullName) {
        changes.push(`Name: "${customer.fullName}" -> "${fn}"`);
        customer.fullName = fn;
      }
    }

    if (body.mobile !== undefined) {
      const mobCheck = normalizeBangladeshMobile(body.mobile);
      if (!mobCheck.valid) return res.status(400).json({ ok: false, error: mobCheck.error });
      const dupMob = db.customers.find(
        (c) =>
          c.id !== customer.id &&
          c.status !== 'archived' &&
          (c.mobile === mobCheck.e164 || c.mobileLocal === mobCheck.local)
      );
      if (dupMob) return res.status(409).json({ ok: false, error: 'Mobile already assigned to another customer.' });
      if (mobCheck.e164 !== customer.mobile) {
        changes.push(`Mobile: ${customer.mobile} -> ${mobCheck.e164}`);
        customer.mobile = mobCheck.e164;
        customer.mobileLocal = mobCheck.local;
      }
    }

    if (body.email !== undefined) {
      const emailCheck = validateEmailStrict(body.email);
      if (!emailCheck.valid) return res.status(400).json({ ok: false, error: emailCheck.error });
      const dupEmail = db.customers.find(
        (c) => c.id !== customer.id && c.status !== 'archived' && c.email === emailCheck.email
      );
      if (dupEmail) return res.status(409).json({ ok: false, error: 'Email already assigned to another customer.' });
      if (emailCheck.email !== customer.email) {
        changes.push(`Email: ${customer.email} -> ${emailCheck.email}`);
        customer.email = emailCheck.email;
        customer.emailVerified = false;
        customer.isVerified = false;
      }
    }

    if (body.district !== undefined) {
      const dist = stripHeaderInjection(sanitizePlainText(body.district, 60), 60) || 'Dhaka';
      if (dist !== customer.district) {
        changes.push(`District: ${customer.district} -> ${dist}`);
        customer.district = dist;
      }
    }

    if (typeof body.receiveMarketingSms === 'boolean' && body.receiveMarketingSms !== customer.receiveMarketingSms) {
      changes.push(`Marketing SMS: ${body.receiveMarketingSms}`);
      customer.receiveMarketingSms = body.receiveMarketingSms;
    }

    customer.updatedAt = new Date().toISOString();

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'admin_edit',
      description: `Admin updated profile (${changes.join('; ') || 'No field changes'})`
    });
    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: customer.id,
      action: 'EDIT_CUSTOMER_PROFILE',
      details: changes.join('; ') || 'No changes'
    });
    writeDb(db);

    return res.json({
      ok: true,
      detail: buildAdminCustomerDetail(db, customer)
    });
  });

  // Admin Change Account Status (Suspend / Reactivate / Archive)
  app.post('/api/admin/customers/:id/status', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && role !== 'order_manager') {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to change customer account status.`
      });
    }

    const newStatus = String(req.body?.status || '') as CustomerAccountStatus;
    if (!['active', 'suspended', 'archived'].includes(newStatus)) {
      return res.status(400).json({ ok: false, error: 'Invalid target account status.' });
    }

    const reason = sanitizePlainText(req.body?.reason || '', 300);
    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    const prevStatus = customer.status;
    const nowIso = new Date().toISOString();
    customer.status = newStatus;
    customer.suspendedReason = newStatus === 'suspended' ? reason || 'Suspended by administrator' : undefined;
    customer.updatedAt = nowIso;

    // Enforce backend restriction immediately by revoking active sessions when suspended/archived
    if (newStatus === 'suspended' || newStatus === 'archived') {
      for (const s of db.customer_sessions) {
        if (s.customerId === customer.id && !s.revokedAt) {
          s.revokedAt = nowIso;
        }
      }
    }

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'status_changed',
      description: `Account status changed from ${prevStatus} to ${newStatus}${reason ? ` (${reason})` : ''}`
    });
    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: customer.id,
      action: `STATUS_${newStatus.toUpperCase()}`,
      details: `Changed status ${prevStatus} -> ${newStatus}${reason ? `: ${reason}` : ''}`
    });
    writeDb(db);

    if (newStatus === 'suspended' || (prevStatus === 'suspended' && newStatus === 'active')) {
      await sendCustomerAccountStatusEmail({
        toEmail: customer.email,
        fullName: customer.fullName,
        newStatus,
        reason
      }).catch(() => {});
    }

    return res.json({
      ok: true,
      detail: buildAdminCustomerDetail(db, customer)
    });
  });

  // Admin Send Password Reset Link (never exposes token or OTP to admin)
  app.post('/api/admin/customers/:id/send-reset', async (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && role !== 'order_manager') {
      return res.status(403).json({
        ok: false,
        error: `Role "${permissions.label}" is not authorized to send password reset links.`
      });
    }

    const emailStatus = getEmailTransportStatus();
    if (!emailStatus.configured) {
      return res.status(503).json({
        ok: false,
        code: 'EMAIL_NOT_CONFIGURED',
        error: emailStatus.missingEnvHint
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    const nowIso = new Date().toISOString();
    for (const v of db.customer_verifications) {
      if (v.customerId === customer.id && v.purpose === 'password_reset' && !v.usedAt) {
        v.usedAt = nowIso;
      }
    }

    const resetToken = generateOpaqueToken(32);
    const otpCode = generateNumericOtp(6);
    db.customer_verifications.unshift({
      id: `rst-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId: customer.id,
      purpose: 'password_reset',
      email: customer.email,
      tokenHash: hashTokenOrOtp(resetToken),
      otpHash: hashTokenOrOtp(otpCode),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      usedAt: null,
      attempts: 0,
      maxAttempts: 5,
      lastSentAt: nowIso,
      createdAt: nowIso
    });

    appendCustomerActivity(db, {
      customerId: customer.id,
      eventType: 'password_reset_requested',
      description: `Admin (${actor}) initiated password reset email`
    });
    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: customer.id,
      action: 'SEND_PASSWORD_RESET',
      details: `Sent password reset email to ${customer.email}`
    });
    writeDb(db);

    const delivery = await sendCustomerPasswordResetEmail({
      toEmail: customer.email,
      fullName: customer.fullName,
      resetToken,
      otpCode,
      originUrl: getRequestOriginUrl(req)
    });

    if (!delivery.ok) {
      return res.status(502).json({
        ok: false,
        error: delivery.error || 'Failed to send password reset email.'
      });
    }

    return res.json({
      ok: true,
      message: `Password reset email sent to ${customer.email}.`,
      detail: buildAdminCustomerDetail(db, customer)
    });
  });

  // Admin Add Internal Customer Note (Never visible to customers)
  app.post('/api/admin/customers/:id/notes', (req, res) => {
    const { actor } = getRequestActor(req);
    const noteText = sanitizePlainText(req.body?.note || '', 2000);
    if (!noteText) {
      return res.status(400).json({ ok: false, error: 'Note text is required.' });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    db.customer_admin_notes.unshift({
      id: `cnote-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      customerId: customer.id,
      adminId: actor,
      adminName: actor,
      note: noteText,
      createdAt: new Date().toISOString()
    });
    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: customer.id,
      action: 'ADD_ADMIN_NOTE',
      details: `Added internal support note (${noteText.slice(0, 60)})`
    });
    writeDb(db);

    return res.status(201).json({
      ok: true,
      detail: buildAdminCustomerDetail(db, customer)
    });
  });

  // Admin Update Customer Return Status
  app.patch('/api/admin/customers/returns/:returnId', (req, res) => {
    const { actor } = getRequestActor(req);
    const status = req.body?.status;
    if (!['requested', 'approved', 'rejected', 'refunded'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Invalid return status.' });
    }

    const db = readDb();
    const ret = db.customer_returns.find((r) => r.id === req.params.returnId);
    if (!ret) {
      return res.status(404).json({ ok: false, error: 'Return request not found.' });
    }

    ret.status = status;
    ret.adminNote = sanitizePlainText(req.body?.adminNote || '', 300) || ret.adminNote;
    ret.updatedAt = new Date().toISOString();

    appendCustomerActivity(db, {
      customerId: ret.customerId,
      eventType: 'return_updated',
      description: `Return request for #${ret.orderId} marked as ${status}`
    });
    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: ret.customerId,
      action: 'UPDATE_RETURN_STATUS',
      details: `Return ${ret.id} (#${ret.orderId}) -> ${status}`
    });
    writeDb(db);

    const customer = db.customers.find((c) => c.id === ret.customerId);
    return res.json({
      ok: true,
      detail: customer ? buildAdminCustomerDetail(db, customer) : null
    });
  });

  // Admin Delete Customer Account (Respects Order/Invoice Retention Policy)
  app.delete('/api/admin/customers/:id', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin') {
      return res.status(403).json({
        ok: false,
        error: `Only Super Admin is authorized to delete customer accounts (current role: "${permissions.label}").`
      });
    }

    const db = readDb();
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      return res.status(404).json({ ok: false, error: 'Customer not found.' });
    }

    const hasOrders = db.store_orders.some((o) => o.customerId === customer.id);
    if (hasOrders) {
      return res.status(409).json({
        ok: false,
        code: 'RETENTION_POLICY_BLOCK',
        error:
          'This customer has order/invoice transaction records and cannot be permanently deleted under data-retention requirements. Please Archive or Suspend the account instead.'
      });
    }

    db.customers = db.customers.filter((c) => c.id !== customer.id);
    db.customer_addresses = db.customer_addresses.filter((a) => a.customerId !== customer.id);
    db.customer_payment_options = db.customer_payment_options.filter((p) => p.customerId !== customer.id);
    db.customer_sessions = db.customer_sessions.filter((s) => s.customerId !== customer.id);
    db.customer_verifications = db.customer_verifications.filter((v) => v.customerId !== customer.id);
    db.customer_wishlists = db.customer_wishlists.filter((w) => w.customerId !== customer.id);

    appendCustomerAdminAudit(db, {
      adminId: actor,
      adminName: actor,
      customerId: customer.id,
      action: 'DELETE_CUSTOMER',
      details: `Permanently deleted customer without order history (${customer.email})`
    });
    writeDb(db);

    return res.json({ ok: true });
  });
}
