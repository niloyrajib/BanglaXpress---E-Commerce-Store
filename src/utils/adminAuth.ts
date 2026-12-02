import type { CmsRoleId } from '../types/cms';
import type { AdminRole, RolePermissions } from '../types/dropship';

export interface AdminSessionProfile {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  cmsRole: CmsRoleId;
  permissions?: RolePermissions;
}

export const BX_ADMIN_SESSION_EXPIRED_EVENT = 'bx_admin_session_expired';
export const BX_ADMIN_AUTHENTICATED_EVENT = 'bx_admin_authenticated';

// In-memory session storage ONLY (never persisted to localStorage or sessionStorage)
let inMemoryAdminToken: string | null = null;
let inMemoryAdminProfile: AdminSessionProfile | null = null;

export function setAdminSession(token: string | null, admin: AdminSessionProfile | null): void {
  inMemoryAdminToken = token && token.trim() ? token.trim() : null;
  inMemoryAdminProfile = admin || null;
  if (inMemoryAdminToken || inMemoryAdminProfile) {
    try {
      window.dispatchEvent(new Event(BX_ADMIN_AUTHENTICATED_EVENT));
    } catch {
      // ignore
    }
  }
}

export function clearAdminSession(): void {
  inMemoryAdminToken = null;
  inMemoryAdminProfile = null;
  try {
    localStorage.removeItem('bx_admin_authenticated');
    localStorage.removeItem('bx_admin_user');
  } catch {
    // ignore
  }
}

export function getAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function getAdminProfile(): AdminSessionProfile | null {
  return inMemoryAdminProfile;
}

export function getAdminAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {
    'X-Requested-With': 'BanglaXpress-Admin'
  };
  if (extra) {
    const h = new Headers(extra);
    h.forEach((value, key) => {
      result[key] = value;
    });
  }
  if (inMemoryAdminToken && !result['Authorization'] && !result['authorization']) {
    result['Authorization'] = `Bearer ${inMemoryAdminToken}`;
  }
  return result;
}

export async function adminFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'BanglaXpress-Admin');
  if (inMemoryAdminToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAdminToken}`);
  }
  const res = await fetch(input, {
    ...init,
    credentials: 'include',
    headers
  });
  if (res.status === 401) {
    const body = await res
      .clone()
      .json()
      .catch(() => null);
    if (body?.code === 'ADMIN_UNAUTHORIZED') {
      clearAdminSession();
      try {
        window.dispatchEvent(new Event(BX_ADMIN_SESSION_EXPIRED_EVENT));
      } catch {
        // ignore
      }
    }
  }
  return res;
}

export async function checkAdminAuthStatus(): Promise<{
  ok: boolean;
  requiresSetup: boolean;
  defaultUsername: string;
}> {
  const res = await fetch('/api/admin/auth/status', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store'
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    return { ok: false, requiresSetup: false, defaultUsername: 'AdminBX' };
  }
  return {
    ok: true,
    requiresSetup: Boolean(data.requiresSetup),
    defaultUsername: String(data.defaultUsername || 'AdminBX')
  };
}

export async function fetchAdminMe(): Promise<{
  ok: boolean;
  authenticated: boolean;
  requiresSetup: boolean;
  defaultUsername?: string;
  admin?: AdminSessionProfile;
}> {
  const headers = getAdminAuthHeaders();
  const res = await fetch('/api/admin/auth/me', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    return { ok: false, authenticated: false, requiresSetup: false };
  }
  if (data.authenticated && data.admin) {
    inMemoryAdminProfile = data.admin as AdminSessionProfile;
  } else {
    inMemoryAdminToken = null;
    inMemoryAdminProfile = null;
  }
  return {
    ok: true,
    authenticated: Boolean(data.authenticated),
    requiresSetup: Boolean(data.requiresSetup),
    defaultUsername: data.defaultUsername,
    admin: data.admin
  };
}

export async function setupFirstAdmin(payload: {
  username: string;
  password: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; token?: string; admin?: AdminSessionProfile; error?: string }> {
  const res = await fetch('/api/admin/auth/setup', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'BanglaXpress-Admin'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error: data?.error || `Setup failed (HTTP ${res.status})`
    };
  }
  setAdminSession(data.token || null, data.admin || null);
  return {
    ok: true,
    token: data.token,
    admin: data.admin
  };
}

export async function loginAdmin(payload: {
  username: string;
  password: string;
  rememberMe?: boolean;
}): Promise<{ ok: boolean; token?: string; admin?: AdminSessionProfile; error?: string }> {
  const res = await fetch('/api/admin/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'BanglaXpress-Admin'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error: data?.error || `Login failed (HTTP ${res.status})`
    };
  }
  setAdminSession(data.token || null, data.admin || null);
  return {
    ok: true,
    token: data.token,
    admin: data.admin
  };
}

export async function logoutAdmin(): Promise<void> {
  try {
    await adminFetch('/api/admin/auth/logout', { method: 'POST' });
  } catch {
    // ignore network failure on logout
  } finally {
    clearAdminSession();
  }
}
