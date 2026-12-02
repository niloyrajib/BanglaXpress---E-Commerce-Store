import React from 'react';
import {
  Calendar,
  Plug,
  RefreshCw,
  Download,
  Printer,
  AlertCircle,
  CheckCircle2,
  Clock
} from 'lucide-react';
import type { DateRangePreset, DateRangeSelection } from '../../../types/seoMarketing';

export function buildDateRangeFromPreset(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  comparePrevious = false
): DateRangeSelection {
  const today = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  if (preset === 'custom' && customStart && customEnd) {
    return {
      preset: 'custom',
      startDate: customStart,
      endDate: customEnd,
      comparePrevious
    };
  }

  const end = new Date(today);
  const start = new Date(today);
  if (preset === 'yesterday') {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  } else if (preset === '7d') {
    start.setDate(start.getDate() - 6);
  } else if (preset === '28d') {
    start.setDate(start.getDate() - 27);
  } else if (preset === '30d') {
    start.setDate(start.getDate() - 29);
  } else if (preset === '90d') {
    start.setDate(start.getDate() - 89);
  }

  return {
    preset,
    startDate: fmt(start),
    endDate: fmt(end),
    comparePrevious
  };
}

export function formatSyncTime(iso: string | null | undefined): string {
  if (!iso) return 'Never synced';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function triggerPrintReport(): void {
  if (typeof window !== 'undefined') {
    window.print();
  }
}

export async function safeParseJsonResponse<T = any>(res: Response): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Request failed with HTTP ${res.status}`);
    }
    return {} as T;
  }
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Server returned an HTML response (HTTP ${res.status}) instead of JSON. Please ensure the backend server is up to date and try again.`
    );
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'Received an invalid JSON response from server.'
        : `Server request failed (HTTP ${res.status}).`
    );
  }
}

interface DateRangeFilterBarProps {
  value: DateRangeSelection;
  onChange: (next: DateRangeSelection) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lastSyncedAt?: string | null;
  onExportCsv?: () => void;
  onPrintPdf?: () => void;
}

export const DateRangeFilterBar: React.FC<DateRangeFilterBarProps> = ({
  value,
  onChange,
  onRefresh,
  isRefreshing,
  lastSyncedAt,
  onExportCsv,
  onPrintPdf
}) => {
  const presets: Array<{ id: DateRangePreset; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: '7d', label: '7D' },
    { id: '28d', label: '28D' },
    { id: '30d', label: '30D' },
    { id: '90d', label: '90D' },
    { id: 'custom', label: 'Custom' }
  ];

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 pr-1">
          <Calendar className="w-3.5 h-3.5 text-[#006B3C]" />
          <span>Range:</span>
        </div>
        <div className="flex flex-wrap items-center gap-1 bg-gray-100 p-1 rounded-lg">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onChange(
                  buildDateRangeFromPreset(
                    p.id,
                    value.startDate,
                    value.endDate,
                    value.comparePrevious
                  )
                )
              }
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                value.preset === p.id
                  ? 'bg-[#006B3C] text-white shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {value.preset === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={value.startDate}
              onChange={(e) =>
                onChange({ ...value, preset: 'custom', startDate: e.target.value })
              }
              className="px-2 py-1 border border-gray-300 rounded-lg text-xs font-mono"
            />
            <span className="text-gray-400">to</span>
            <input
              type="date"
              value={value.endDate}
              onChange={(e) =>
                onChange({ ...value, preset: 'custom', endDate: e.target.value })
              }
              className="px-2 py-1 border border-gray-300 rounded-lg text-xs font-mono"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {lastSyncedAt && (
          <span className="text-[11px] text-gray-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Synced: {formatSyncTime(lastSyncedAt)}
          </span>
        )}
        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        )}
        {onPrintPdf && (
          <button
            type="button"
            onClick={onPrintPdf}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="px-3 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface NotConnectedCardProps {
  title: string;
  description: string;
  requirements: string[];
  onConnectClick: () => void;
  errorMessage?: string | null;
}

export const NotConnectedCard: React.FC<NotConnectedCardProps> = ({
  title,
  description,
  requirements,
  onConnectClick,
  errorMessage
}) => {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-6 sm:p-8 shadow-xs max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-start gap-4">
        <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
          <Plug className="w-5 h-5" />
        </div>
        <div className="flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-gray-900">{title}</h3>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
              Not Connected
            </span>
          </div>
          <p className="text-xs text-gray-600 leading-relaxed">{description}</p>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 space-y-1.5">
            <p className="text-[11px] font-bold text-gray-700 uppercase tracking-wide">
              Required to display live verified metrics (Zero fabricated statistics)
            </p>
            <ul className="space-y-1">
              {requirements.map((req, idx) => (
                <li key={idx} className="text-xs text-gray-600 flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#006B3C] shrink-0 mt-0.5" />
                  <span>{req}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={onConnectClick}
              className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer transition-colors"
            >
              <Plug className="w-3.5 h-3.5" />
              <span>Configure & Connect API</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ScoreBadge: React.FC<{ score: number | null; label?: string }> = ({ score, label }) => {
  if (score === null || !Number.isFinite(score)) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-bold bg-gray-100 text-gray-500 border border-gray-200">
        N/A
      </span>
    );
  }
  const color =
    score >= 80
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : score >= 55
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-rose-50 text-rose-800 border-rose-200';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono font-bold border ${color}`}>
      <span>{score}/100</span>
      {label && <span className="font-sans font-semibold text-[10px]">{label}</span>}
    </span>
  );
};
