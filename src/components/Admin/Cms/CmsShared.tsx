import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Archive, EyeOff, FileEdit, X } from 'lucide-react';
import type { CmsPageStatus, CmsRoleId } from '../../../types/cms';
import { adminFetch } from '../../../utils/adminAuth';

export interface CmsApiResponse<T = any> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  requiresConfirmation?: boolean;
  inUse?: boolean;
  issues?: any[];
  usages?: any[];
  [key: string]: any;
}

export async function cmsApiFetch<T = any>(
  url: string,
  role: CmsRoleId,
  options?: RequestInit
): Promise<CmsApiResponse<T>> {
  const headers = new Headers(options?.headers || {});
  if (!headers.has('Content-Type') && !(options?.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-cms-role', role);

  const res = await adminFetch(url, {
    ...options,
    headers
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: res.status || 503,
      error:
        'BanglaXpress Node.js backend API is not reachable on this host (received HTML instead of JSON). In cPanel -> Setup Node.js App, make sure the app at /home/kashmirp/banglaxpress.store is running with startup file "app.cjs" and has been restarted after running "npm run build:cpanel".'
    };
  }
  let payload: any = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }
  return {
    ...payload,
    ok: Boolean(res.ok && payload.ok !== false),
    status: res.status
  };
}

export const BX_CMS_UPDATED_EVENT = 'bx_cms_updated';

export function notifyCmsStorefrontUpdated() {
  try {
    window.dispatchEvent(new Event(BX_CMS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}

export function formatCmsDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export const CmsStatusBadge: React.FC<{ status: CmsPageStatus; scheduledAt?: string | null }> = ({
  status,
  scheduledAt
}) => {
  switch (status) {
    case 'published':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          Published
        </span>
      );
    case 'scheduled':
      return (
        <span
          title={scheduledAt ? `Scheduled for ${formatCmsDate(scheduledAt)}` : 'Scheduled'}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200"
        >
          <Clock className="w-3 h-3" />
          Scheduled
        </span>
      );
    case 'unpublished':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
          <EyeOff className="w-3 h-3" />
          Unpublished
        </span>
      );
    case 'archived':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
          <Archive className="w-3 h-3" />
          Archived
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
          <FileEdit className="w-3 h-3" />
          Draft
        </span>
      );
  }
};

interface CmsConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning';
  details?: string[];
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

export const CmsConfirmDialog: React.FC<CmsConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  details = [],
  onConfirm,
  onCancel,
  busy = false
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-5 flex items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              variant === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{message}</p>
            {details.length > 0 && (
              <ul className="mt-3 space-y-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] text-slate-700 max-h-36 overflow-y-auto">
                {details.map((d, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-rose-500 font-bold">•</span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer transition-colors shadow-xs disabled:opacity-60 ${
              variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
