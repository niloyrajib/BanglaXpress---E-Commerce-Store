import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { CmsRoleId } from '../src/types/cms.ts';
import type { AdminRole } from '../src/types/dropship.ts';
import { readDb, writeDb, ROLE_PERMISSIONS_LIST, type AdminAccountRecord, type AdminSessionRecord, type DropshipDatabaseState } from './db.ts';

export const ADMIN_SESSION_COOKIE = 'bx_admin_session';

declare global {
  namespace Express {
    interface Request {
      adminSession?: AdminSessionRecord;
    }
  }
}

const loginAttemptMap = new Map<string, number[]>();

function hashPasscode(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasscodeHash(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function extractAdminBearerOrCookie(req: Request): { token: string | null; viaBearer: boolean } {
  const authHeader = req.header('authorization') || req.header('Authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token) return { token, viaBearer: true };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE];
  return {
    token: cookieToken && cookieToken.trim() ? cookieToken.trim() : null,
    viaBearer: false
  };
}

function isRequestSecure(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.header('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setAdminSessionCookie(req: Request, res: Response, token: string, maxAgeSeconds: number) {
  const secure = isRequestSecure(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${Math.max(60, Math.floor(maxAgeSeconds))}`
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearAdminSessionCookie(req: Request, res: Response) {
  const secure = isRequestSecure(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0'
  ];
  if (secure) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function verifyCookieMutationOrigin(req: Request): boolean {
  const customHeader = req.header('x-requested-with');
  if (customHeader && customHeader.trim().length > 0) return true;

  const expectedHost = String(req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = req.header('origin');
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      return Boolean(expectedHost && originHost === expectedHost);
    } catch {
      return false;
    }
  }
  const refererHeader = req.header('referer');
  if (refererHeader) {
    try {
      const refHost = new URL(refererHeader).host.toLowerCase();
      return Boolean(expectedHost && refHost === expectedHost);
    } catch {
      return false;
    }
  }
  return false;
}

function getEnvAdminCredentials(): { username: string; passcode: string } | null {
  const passcode = String(
    process.env.ADMIN_PASSCODE || process.env.ADMIN_INITIAL_PASSWORD || ''
  ).trim();
  if (!passcode) return null;
  const username = String(process.env.ADMIN_USER_ID || 'AdminBX').trim() || 'AdminBX';
  return { username, passcode };
}

function pruneExpiredSessions(db: DropshipDatabaseState): boolean {
  if (!Array.isArray(db.admin_sessions)) {
    db.admin_sessions = [];
    return false;
  }
  const nowMs = Date.now();
  const before = db.admin_sessions.length;
  db.admin_sessions = db.admin_sessions.filter((s) => {
    const exp = Date.parse(s.expiresAt);
    return !Number.isNaN(exp) && exp > nowMs;
  });
  return db.admin_sessions.length !== before;
}

function createSessionForAccount(
  db: DropshipDatabaseState,
  account: AdminAccountRecord,
  rememberMe: boolean
): { rawToken: string; session: AdminSessionRecord; maxAgeSeconds: number } {
  pruneExpiredSessions(db);
  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const maxAgeSeconds = rememberMe ? 7 * 24 * 60 * 60 : 12 * 60 * 60;
  const expiresAt = new Date(now.getTime() + maxAgeSeconds * 1000).toISOString();
  const session: AdminSessionRecord = {
    tokenHash: hashSessionToken(rawToken),
    adminId: account.id,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    cmsRole: account.cmsRole,
    createdAt: now.toISOString(),
    expiresAt,
    lastActiveAt: now.toISOString()
  };
  db.admin_sessions = Array.isArray(db.admin_sessions) ? db.admin_sessions : [];
  db.admin_sessions.unshift(session);
  if (db.admin_sessions.length > 50) {
    db.admin_sessions = db.admin_sessions.slice(0, 50);
  }
  return { rawToken, session, maxAgeSeconds };
}

function formatAdminPublicPayload(account: {
  adminId?: string;
  id?: string;
  username: string;
  displayName: string;
  role: AdminRole;
  cmsRole: CmsRoleId;
}) {
  const perms =
    ROLE_PERMISSIONS_LIST.find((r) => r.role === account.role) || ROLE_PERMISSIONS_LIST[0];
  return {
    id: account.adminId || account.id || 'admin-1',
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    cmsRole: account.cmsRole,
    permissions: perms
  };
}

export function resolveAdminSession(req: Request): AdminSessionRecord | null {
  if (req.adminSession) return req.adminSession;
  const { token: rawToken } = extractAdminBearerOrCookie(req);
  if (!rawToken) return null;

  const db = readDb();
  const sessions = Array.isArray(db.admin_sessions) ? db.admin_sessions : [];
  const tokenHash = hashSessionToken(rawToken);
  const nowMs = Date.now();
  const matched = sessions.find((s) => s.tokenHash === tokenHash);
  if (!matched) return null;
  const expMs = Date.parse(matched.expiresAt);
  if (Number.isNaN(expMs) || expMs <= nowMs) {
    pruneExpiredSessions(db);
    writeDb(db);
    return null;
  }
  req.adminSession = matched;
  return matched;
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const { viaBearer } = extractAdminBearerOrCookie(req);
  const session = resolveAdminSession(req);
  if (!session) {
    return res.status(401).json({
      ok: false,
      code: 'ADMIN_UNAUTHORIZED',
      error: 'Administrator authentication required. Please log in to continue.'
    });
  }
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (isMutation && !viaBearer && !verifyCookieMutationOrigin(req)) {
    return res.status(403).json({
      ok: false,
      code: 'CSRF_ORIGIN_MISMATCH',
      error: 'Cross-origin cookie request rejected. Include a valid session Bearer token or origin header.'
    });
  }
  return next();
}

export function registerAdminAuthRoutes(app: Express): void {
  // Status probe: tells UI whether first-run setup is needed (no secrets exposed)
  app.get('/api/admin/auth/status', (_req, res) => {
    const db = readDb();
    const accounts = Array.isArray(db.admin_accounts) ? db.admin_accounts : [];
    const envCreds = getEnvAdminCredentials();
    const hasConfiguredAdmin = accounts.length > 0 || Boolean(envCreds);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      requiresSetup: !hasConfiguredAdmin,
      defaultUsername: envCreds?.username || 'AdminBX'
    });
  });

  // Check active session (supports HttpOnly cookie or Bearer token)
  app.get('/api/admin/auth/me', (req, res) => {
    const db = readDb();
    const accounts = Array.isArray(db.admin_accounts) ? db.admin_accounts : [];
    const envCreds = getEnvAdminCredentials();
    const requiresSetup = accounts.length === 0 && !envCreds;
    const session = resolveAdminSession(req);

    res.setHeader('Cache-Control', 'no-store');
    if (!session) {
      return res.json({
        ok: true,
        authenticated: false,
        requiresSetup,
        defaultUsername: envCreds?.username || 'AdminBX'
      });
    }
    return res.json({
      ok: true,
      authenticated: true,
      requiresSetup: false,
      admin: formatAdminPublicPayload(session)
    });
  });

  // One-time first-run administrator setup (blocked permanently once an admin exists or env passcode is configured)
  app.post('/api/admin/auth/setup', (req, res) => {
    const db = readDb();
    const accounts = Array.isArray(db.admin_accounts) ? db.admin_accounts : [];
    const envCreds = getEnvAdminCredentials();
    if (accounts.length > 0 || envCreds) {
      return res.status(409).json({
        ok: false,
        error: 'Administrator account is already configured. Please log in with your credentials.'
      });
    }

    const username = String(req.body?.username || 'AdminBX').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword ?? password);

    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      return res.status(400).json({
        ok: false,
        error: 'Admin ID must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
      });
    }
    if (password.length < 8) {
      return res.status(400).json({
        ok: false,
        error: 'Password must be at least 8 characters long.'
      });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({
        ok: false,
        error: 'Password confirmation does not match.'
      });
    }

    const now = new Date().toISOString();
    const newAccount: AdminAccountRecord = {
      id: `adm-${Date.now().toString(36)}`,
      username,
      displayName: `${username} (Super Admin)`,
      role: 'super_admin',
      cmsRole: 'super_admin',
      passwordHash: hashPasscode(password),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now
    };
    db.admin_accounts = [newAccount];

    const { rawToken, session, maxAgeSeconds } = createSessionForAccount(db, newAccount, true);
    writeDb(db);
    setAdminSessionCookie(req, res, rawToken, maxAgeSeconds);

    return res.status(201).json({
      ok: true,
      token: rawToken,
      admin: formatAdminPublicPayload(session)
    });
  });

  // Administrator login
  app.post('/api/admin/auth/login', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const nowMs = Date.now();
    const windowMs = 15 * 60 * 1000;
    const recentFailures = (loginAttemptMap.get(clientIp) || []).filter((ts) => nowMs - ts < windowMs);
    if (recentFailures.length >= 10) {
      return res.status(429).json({
        ok: false,
        error: 'Too many failed login attempts. Please wait a few minutes and try again.'
      });
    }

    const usernameInput = String(req.body?.username || '').trim();
    const passwordInput = String(req.body?.password || '');
    const rememberMe = Boolean(req.body?.rememberMe ?? true);

    if (!usernameInput || !passwordInput) {
      return res.status(400).json({
        ok: false,
        error: 'Admin ID and password are required.'
      });
    }

    const db = readDb();
    const accounts = Array.isArray(db.admin_accounts) ? db.admin_accounts : [];
    const envCreds = getEnvAdminCredentials();

    let matchedAccount: AdminAccountRecord | undefined = accounts.find(
      (a) => a.username.toLowerCase() === usernameInput.toLowerCase()
    );

    let passwordValid = false;
    if (matchedAccount && verifyPasscodeHash(passwordInput, matchedAccount.passwordHash)) {
      passwordValid = true;
    } else if (
      envCreds &&
      usernameInput.toLowerCase() === envCreds.username.toLowerCase() &&
      passwordInput.length === envCreds.passcode.length &&
      crypto.timingSafeEqual(Buffer.from(passwordInput), Buffer.from(envCreds.passcode))
    ) {
      passwordValid = true;
      const now = new Date().toISOString();
      if (!matchedAccount) {
        matchedAccount = {
          id: `adm-env-${Date.now().toString(36)}`,
          username: envCreds.username,
          displayName: `${envCreds.username} (Super Admin)`,
          role: 'super_admin',
          cmsRole: 'super_admin',
          passwordHash: hashPasscode(envCreds.passcode),
          createdAt: now,
          updatedAt: now,
          lastLoginAt: now
        };
        db.admin_accounts = [...accounts, matchedAccount];
      } else {
        matchedAccount.passwordHash = hashPasscode(envCreds.passcode);
        matchedAccount.updatedAt = now;
      }
    }

    if (!passwordValid || !matchedAccount) {
      recentFailures.push(nowMs);
      loginAttemptMap.set(clientIp, recentFailures);
      return res.status(401).json({
        ok: false,
        error: 'ভুল অ্যাডমিন আইডি অথবা পাসওয়ার্ড! অনুগ্রহ করে সঠিক তথ্য প্রদান করুন।'
      });
    }

    loginAttemptMap.delete(clientIp);
    matchedAccount.lastLoginAt = new Date().toISOString();
    const { rawToken, session, maxAgeSeconds } = createSessionForAccount(db, matchedAccount, rememberMe);
    writeDb(db);
    setAdminSessionCookie(req, res, rawToken, maxAgeSeconds);

    return res.json({
      ok: true,
      token: rawToken,
      admin: formatAdminPublicPayload(session)
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const { token: rawToken } = extractAdminBearerOrCookie(req);
    if (rawToken) {
      const db = readDb();
      const tokenHash = hashSessionToken(rawToken);
      if (Array.isArray(db.admin_sessions)) {
        const before = db.admin_sessions.length;
        db.admin_sessions = db.admin_sessions.filter((s) => s.tokenHash !== tokenHash);
        if (db.admin_sessions.length !== before) {
          writeDb(db);
        }
      }
    }
    clearAdminSessionCookie(req, res);
    return res.json({ ok: true });
  });
}
