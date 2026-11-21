import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Inbox,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Reply,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  X
} from 'lucide-react';
import type {
  CmsAdminBootstrapPayload,
  CmsContactInquiryStatus,
  CmsContactSubmission,
  CmsEmailDeliveryStatus,
  CmsEmailTransportStatus,
  CmsRoleId
} from '../../../types/cms';
import { cmsApiFetch, formatCmsDate } from '../Cms/CmsShared';

interface CustomerMessagesPanelProps {
  submissions: CmsContactSubmission[];
  emailTransportStatus?: CmsEmailTransportStatus | null;
  role?: CmsRoleId;
  onBootstrapUpdate?: (data: CmsAdminBootstrapPayload) => void;
  onRefresh?: () => Promise<void> | void;
  isRefreshing?: boolean;
  showToast: (msg: string) => void;
}

const INQUIRY_STATUS_META: Record<
  'new' | 'in_progress' | 'resolved' | 'archived',
  { label: string; className: string }
> = {
  new: {
    label: 'New',
    className: 'bg-rose-50 text-rose-700 border-rose-200'
  },
  in_progress: {
    label: 'In Progress',
    className: 'bg-amber-50 text-amber-800 border-amber-200'
  },
  resolved: {
    label: 'Resolved',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200'
  },
  archived: {
    label: 'Archived',
    className: 'bg-slate-100 text-slate-600 border-slate-200'
  }
};

const EMAIL_STATUS_META: Record<
  CmsEmailDeliveryStatus,
  { label: string; className: string }
> = {
  sent: {
    label: 'Delivered',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  pending: {
    label: 'Pending Retry',
    className: 'bg-amber-50 text-amber-800 border-amber-200'
  },
  failed: {
    label: 'Failed',
    className: 'bg-rose-50 text-rose-700 border-rose-200'
  }
};

function normalizeStatus(status: CmsContactInquiryStatus): 'new' | 'in_progress' | 'resolved' | 'archived' {
  if (status === 'read') return 'in_progress';
  if (status === 'new' || status === 'in_progress' || status === 'resolved' || status === 'archived') {
    return status;
  }
  return 'new';
}

function buildMailtoHref(msg: CmsContactSubmission): string {
  const subject = encodeURIComponent(`Re: ${msg.subject || 'Your BanglaXpress Inquiry'} [${msg.id}]`);
  const body = encodeURIComponent(
    `Hello ${msg.name},\n\nThank you for contacting BanglaXpress.\n\n---\nOriginal Message (${msg.id}):\n${msg.message}`
  );
  return `mailto:${encodeURIComponent(msg.email)}?subject=${subject}&body=${body}`;
}

function buildWhatsAppHref(msg: CmsContactSubmission): string {
  const digits = msg.phone.replace(/\D/g, '');
  const normalized = digits.startsWith('01') ? `88${digits}` : digits;
  const text = encodeURIComponent(
    `Hello ${msg.name}, this is BanglaXpress Customer Support regarding your inquiry (${msg.id}): "${msg.subject}".`
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

export const CustomerMessagesPanel: React.FC<CustomerMessagesPanelProps> = ({
  submissions,
  emailTransportStatus,
  role = 'super_admin' as CmsRoleId,
  onBootstrapUpdate,
  onRefresh,
  isRefreshing = false,
  showToast
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'in_progress' | 'resolved' | 'archived'>('all');
  const [emailStatusFilter, setEmailStatusFilter] = useState<'all' | CmsEmailDeliveryStatus>('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [customFromDate, setCustomFromDate] = useState('');
  const [customToDate, setCustomToDate] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [replyOpen, setReplyOpen] = useState(false);
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const selectedSubmission = useMemo(
    () => submissions.find((s) => s.id === selectedId) || null,
    [submissions, selectedId]
  );

  const stats = useMemo(() => {
    let newCount = 0;
    let inProgressCount = 0;
    let resolvedCount = 0;
    let archivedCount = 0;
    let deliveredCount = 0;
    let failedOrPendingCount = 0;

    for (const item of submissions) {
      const st = normalizeStatus(item.status);
      if (st === 'new') newCount++;
      else if (st === 'in_progress') inProgressCount++;
      else if (st === 'resolved') resolvedCount++;
      else if (st === 'archived') archivedCount++;

      const es = item.emailDeliveryStatus || 'failed';
      if (es === 'sent') deliveredCount++;
      else failedOrPendingCount++;
    }

    return {
      total: submissions.length,
      newCount,
      inProgressCount,
      resolvedCount,
      archivedCount,
      deliveredCount,
      failedOrPendingCount
    };
  }, [submissions]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return submissions.filter((item) => {
      const st = normalizeStatus(item.status);
      const es: CmsEmailDeliveryStatus = item.emailDeliveryStatus || 'failed';

      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (emailStatusFilter !== 'all' && es !== emailStatusFilter) return false;

      const createdTs = Date.parse(item.createdAt);
      if (Number.isFinite(createdTs)) {
        if (datePreset === 'today' && createdTs < startOfToday.getTime()) return false;
        if (datePreset === '7d' && now - createdTs > 7 * 86_400_000) return false;
        if (datePreset === '30d' && now - createdTs > 30 * 86_400_000) return false;
        if (datePreset === 'custom') {
          if (customFromDate) {
            const fromTs = Date.parse(`${customFromDate}T00:00:00`);
            if (Number.isFinite(fromTs) && createdTs < fromTs) return false;
          }
          if (customToDate) {
            const toTs = Date.parse(`${customToDate}T23:59:59.999`);
            if (Number.isFinite(toTs) && createdTs > toTs) return false;
          }
        }
      }

      if (q) {
        const haystack = `${item.id} ${item.name} ${item.phone} ${item.email} ${item.subject} ${item.message}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [submissions, searchQuery, statusFilter, emailStatusFilter, datePreset, customFromDate, customToDate]);

  const handleStatusChange = async (
    id: string,
    status: 'new' | 'in_progress' | 'resolved' | 'archived'
  ) => {
    setUpdatingId(id);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/contact-submissions/${encodeURIComponent(id)}`,
        role,
        {
          method: 'PUT',
          body: JSON.stringify({ status })
        }
      );
      if (res.ok && res.data) {
        onBootstrapUpdate?.(res.data);
        showToast(`Inquiry ${id} marked as ${INQUIRY_STATUS_META[status].label}.`);
      } else {
        showToast(res.error || 'Failed to update inquiry status.');
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRetryEmail = async (id: string) => {
    setRetryingId(id);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/contact-submissions/${encodeURIComponent(id)}/retry-email`,
        role,
        { method: 'POST' }
      );
      if (res.data) {
        onBootstrapUpdate?.(res.data);
      }
      if (res.ok) {
        showToast(`Email delivered to support@banglaxpress.store for ${id}.`);
      } else {
        showToast(res.error || 'Email delivery retry failed.');
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleSendBackendReply = async () => {
    if (!selectedSubmission) return;
    if (!replyBody.trim() || replyBody.trim().length < 3) {
      showToast('Please enter a reply message.');
      return;
    }
    setSendingReply(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/contact-submissions/${encodeURIComponent(selectedSubmission.id)}/reply`,
        role,
        {
          method: 'POST',
          body: JSON.stringify({
            subject: replySubject,
            body: replyBody
          })
        }
      );
      if (res.data) onBootstrapUpdate?.(res.data);
      if (res.ok) {
        showToast(`Reply sent to ${selectedSubmission.email}.`);
        setReplyBody('');
        setReplyOpen(false);
      } else {
        showToast(res.error || 'Failed to send reply email.');
      }
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Email Transport Status Strip */}
      {emailTransportStatus && (
        <div
          className={`rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
            emailTransportStatus.configured
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50/80 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {emailTransportStatus.configured ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-bold">
                {emailTransportStatus.configured
                  ? `Automatic Email Delivery Active (${emailTransportStatus.activeProvider.toUpperCase()})`
                  : 'Email Delivery Provider Pending Configuration'}
              </p>
              <p className="text-[11px] opacity-90">
                Destination: <strong className="font-mono">{emailTransportStatus.recipientEmail}</strong> ·
                Sender: <strong className="font-mono">{emailTransportStatus.senderEmail}</strong> ·
                Website: <strong className="font-mono">{emailTransportStatus.websiteUrl}</strong>
              </p>
              {!emailTransportStatus.configured && (
                <p className="text-[11px] text-amber-800 pt-0.5">
                  {emailTransportStatus.missingEnvHint} Customer messages are still saved here so you can retry email delivery anytime.
                </p>
              )}
            </div>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={() => onRefresh()}
              disabled={isRefreshing}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Inquiries', value: stats.total, accent: 'text-slate-900' },
          { label: 'New', value: stats.newCount, accent: 'text-rose-600' },
          { label: 'In Progress', value: stats.inProgressCount, accent: 'text-amber-600' },
          { label: 'Resolved', value: stats.resolvedCount, accent: 'text-emerald-600' },
          { label: 'Emails Delivered', value: stats.deliveredCount, accent: 'text-emerald-700' },
          { label: 'Pending / Failed', value: stats.failedOrPendingCount, accent: 'text-rose-700' }
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs"
          >
            <p className="text-[11px] font-semibold text-slate-500">{card.label}</p>
            <p className={`text-xl font-black font-mono mt-1 ${card.accent}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {/* Search & Multi-Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        {/* Quick Status Filter Tabs (All, New, In Progress, Resolved, Archived) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter inquiries by status">
            {(
              [
                { id: 'all', label: 'All', count: stats.total },
                { id: 'new', label: 'New', count: stats.newCount },
                { id: 'in_progress', label: 'In Progress', count: stats.inProgressCount },
                { id: 'resolved', label: 'Resolved', count: stats.resolvedCount },
                { id: 'archived', label: 'Archived', count: stats.archivedCount }
              ] as const
            ).map((tab) => {
              const isActive = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Submission ID, customer name, phone, email, subject, or message..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 outline-hidden focus:border-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by Email Delivery Status"
              value={emailStatusFilter}
              onChange={(e) => setEmailStatusFilter(e.target.value as typeof emailStatusFilter)}
              className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="all">All Email Statuses</option>
              <option value="sent">Email Delivered</option>
              <option value="pending">Pending Retry</option>
              <option value="failed">Email Failed</option>
            </select>

            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'All Dates' },
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: '7D' },
                  { id: '30d', label: '30D' },
                  { id: 'custom', label: 'Custom' }
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDatePreset(preset.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    datePreset === preset.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs border-t border-slate-100">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="font-semibold text-slate-600">Date Range:</span>
            <input
              type="date"
              value={customFromDate}
              onChange={(e) => setCustomFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customToDate}
              onChange={(e) => setCustomToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
            />
          </div>
        )}
      </div>

      {/* Customer Inquiries Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
            <Inbox className="w-4 h-4 text-rose-600" />
            <span>
              Contact Inquiries ({filteredSubmissions.length}
              {filteredSubmissions.length !== submissions.length ? ` of ${submissions.length}` : ''})
            </span>
          </h3>
        </div>

        {filteredSubmissions.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">No customer inquiries match your filters.</p>
            <p>Submissions from the Contact Us page automatically appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-[10.5px] uppercase font-bold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Submission ID &amp; Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Subject &amp; Message</th>
                  <th className="px-4 py-3">Email Delivery</th>
                  <th className="px-4 py-3">Inquiry Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubmissions.map((msg) => {
                  const st = normalizeStatus(msg.status);
                  const es: CmsEmailDeliveryStatus = msg.emailDeliveryStatus || 'failed';
                  const stMeta = INQUIRY_STATUS_META[st];
                  const esMeta = EMAIL_STATUS_META[es];
                  const attemptCount = msg.deliveryAttempts?.length || 0;

                  return (
                    <tr key={msg.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(msg.id);
                            setReplyOpen(false);
                          }}
                          className="font-mono font-bold text-slate-900 hover:text-rose-600 cursor-pointer block"
                        >
                          {msg.id}
                        </button>
                        <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" />
                          {formatCmsDate(msg.createdAt)}
                        </span>
                      </td>

                      <td className="px-4 py-3 min-w-[170px]">
                        <p className="font-bold text-slate-900">{msg.name}</p>
                        <p className="text-[11px] font-mono text-slate-600 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{msg.phone || '—'}</span>
                        </p>
                        {msg.email ? (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate max-w-[200px]">
                            <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{msg.email}</span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-400 italic mt-0.5">No email provided</p>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[300px]">
                        <p className="font-bold text-slate-900 truncate">{msg.subject}</p>
                        <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 whitespace-pre-line">
                          {msg.message}
                        </p>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${esMeta.className}`}
                        >
                          {es === 'sent' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertCircle className="w-3 h-3" />
                          )}
                          <span>{esMeta.label}</span>
                        </span>
                        <p className="text-[10px] text-slate-400 mt-1">
                          {attemptCount} attempt{attemptCount === 1 ? '' : 's'}
                          {msg.emailProvider && msg.emailProvider !== 'none'
                            ? ` · ${msg.emailProvider.toUpperCase()}`
                            : ''}
                        </p>
                        {es !== 'sent' && (
                          <button
                            type="button"
                            disabled={retryingId === msg.id}
                            onClick={() => handleRetryEmail(msg.id)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {retryingId === msg.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCw className="w-3 h-3" />
                            )}
                            <span>Retry Email</span>
                          </button>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${stMeta.className}`}
                        >
                          {stMeta.label}
                        </span>
                        <div className="mt-1.5">
                          <select
                            aria-label={`Change status for ${msg.id}`}
                            disabled={updatingId === msg.id}
                            value={st}
                            onChange={(e) =>
                              handleStatusChange(
                                msg.id,
                                e.target.value as 'new' | 'in_progress' | 'resolved' | 'archived'
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            <option value="new">Mark New</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                            <option value="archived">Archive</option>
                          </select>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(msg.id);
                              setReplyOpen(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            title="View full message details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Details</span>
                          </button>

                          {msg.email ? (
                            <a
                              href={buildMailtoHref(msg)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] inline-flex items-center gap-1"
                              title={`Reply to ${msg.email} in your email client`}
                            >
                              <Reply className="w-3.5 h-3.5" />
                              <span>Reply</span>
                            </a>
                          ) : (
                            <a
                              href={buildWhatsAppHref(msg)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1"
                              title="Customer did not provide an email address — reply via WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Complete Message Detail & Reply Modal */}
      {selectedSubmission && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-black text-slate-900">
                    {selectedSubmission.id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      INQUIRY_STATUS_META[normalizeStatus(selectedSubmission.status)].className
                    }`}
                  >
                    {INQUIRY_STATUS_META[normalizeStatus(selectedSubmission.status)].label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      EMAIL_STATUS_META[selectedSubmission.emailDeliveryStatus || 'failed'].className
                    }`}
                  >
                    Email: {EMAIL_STATUS_META[selectedSubmission.emailDeliveryStatus || 'failed'].label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Submitted {formatCmsDate(selectedSubmission.createdAt)} · Recipient:{' '}
                  <span className="font-mono">{selectedSubmission.recipientEmail || 'support@banglaxpress.store'}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Customer Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Customer Name</p>
                  <p className="font-bold text-slate-900 mt-0.5">{selectedSubmission.name}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Phone Number</p>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {selectedSubmission.phone || 'Not provided'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Email Address</p>
                  <p className="text-slate-900 mt-0.5">
                    {selectedSubmission.email || <span className="italic text-slate-400">Not provided</span>}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-bold text-slate-500">Subject</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{selectedSubmission.subject}</p>
                </div>
              </div>

              {/* Complete Message */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Complete Customer Message
                </p>
                <div className="p-4 rounded-xl border border-slate-200 bg-white text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {selectedSubmission.message}
                </div>
              </div>

              {/* Status Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">Set Status:</span>
                  {(['new', 'in_progress', 'resolved', 'archived'] as const).map((st) => {
                    const active = normalizeStatus(selectedSubmission.status) === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingId === selectedSubmission.id}
                        onClick={() => handleStatusChange(selectedSubmission.id, st)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer inline-flex items-center gap-1 ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {st === 'archived' && <Archive className="w-3 h-3" />}
                        <span>{INQUIRY_STATUS_META[st].label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Reply Shortcuts */}
                <div className="flex flex-wrap items-center gap-2">
                  {selectedSubmission.email && (
                    <>
                      <a
                        href={buildMailtoHref(selectedSubmission)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-[11px] inline-flex items-center gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5 text-blue-600" />
                        <span>Open Email App</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          if (!replyOpen) {
                            setReplySubject(
                              `Re: ${selectedSubmission.subject || 'Your BanglaXpress Inquiry'} [${selectedSubmission.id}]`
                            );
                          }
                          setReplyOpen((prev) => !prev);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        <span>{replyOpen ? 'Hide Reply Box' : 'Reply via Server'}</span>
                      </button>
                    </>
                  )}
                  {selectedSubmission.phone && (
                    <a
                      href={buildWhatsAppHref(selectedSubmission)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Direct Server Reply Box */}
              {replyOpen && selectedSubmission.email && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-slate-900">
                      Send Reply Email to {selectedSubmission.email}
                    </p>
                    <span className="text-[10px] font-semibold text-slate-500">
                      Reply-To: support@banglaxpress.store
                    </span>
                  </div>
                  <input
                    type="text"
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                    placeholder="Reply subject"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <textarea
                    rows={4}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write your reply to the customer..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReplyOpen(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={sendingReply}
                      onClick={handleSendBackendReply}
                      className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {sendingReply ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{sendingReply ? 'Sending Reply...' : 'Send Reply Email'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Email Delivery Attempts Audit Log */}
              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Email Delivery Attempts ({selectedSubmission.deliveryAttempts?.length || 0})
                  </p>
                  <button
                    type="button"
                    disabled={retryingId === selectedSubmission.id}
                    onClick={() => handleRetryEmail(selectedSubmission.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {retryingId === selectedSubmission.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {selectedSubmission.emailDeliveryStatus === 'sent'
                        ? 'Resend Notification Email'
                        : 'Retry Email Delivery'}
                    </span>
                  </button>
                </div>

                {selectedSubmission.emailLastError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                    <strong>Last Error:</strong> {selectedSubmission.emailLastError}
                  </div>
                )}

                {(!selectedSubmission.deliveryAttempts ||
                  selectedSubmission.deliveryAttempts.length === 0) ? (
                  <p className="text-[11px] text-slate-400 italic">
                    No delivery attempts recorded yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedSubmission.deliveryAttempts.map((att) => (
                      <div
                        key={`${att.attemptNumber}-${att.attemptedAt}`}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-800">
                              #{att.attemptNumber}
                            </span>
                            <span
                              className={`px-1.5 py-0.2 rounded font-bold uppercase text-[9.5px] ${
                                att.status === 'sent'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {att.status}
                            </span>
                            <span className="text-slate-500">
                              {att.provider.toUpperCase()} ({att.triggeredBy.replace('_', ' ')})
                            </span>
                          </div>
                          {att.messageId && (
                            <p className="font-mono text-[10px] text-slate-500">
                              Message ID: {att.messageId}
                            </p>
                          )}
                          {att.error && <p className="text-rose-700">{att.error}</p>}
                        </div>
                        <span className="text-slate-400 shrink-0">
                          {formatCmsDate(att.attemptedAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Admin Replies History */}
              {selectedSubmission.adminReplies && selectedSubmission.adminReplies.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Admin Reply History ({selectedSubmission.adminReplies.length})
                  </p>
                  {selectedSubmission.adminReplies.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1 text-[11px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{rep.subject}</span>
                        <span className="text-slate-500">
                          {rep.sentBy} · {formatCmsDate(rep.sentAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 whitespace-pre-wrap">{rep.body}</p>
                      {rep.error && <p className="text-rose-700">Error: {rep.error}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * STANDALONE ADMIN VIEW: Admin Panel -> Customer Messages / Contact Inquiries
 * ========================================================================== */
interface CustomerMessagesViewProps {
  showToast: (msg: string) => void;
  onUnreadCountChange?: (newCount: number) => void;
}

export const CustomerMessagesView: React.FC<CustomerMessagesViewProps> = ({
  showToast,
  onUnreadCountChange
}) => {
  const [submissions, setSubmissions] = useState<CmsContactSubmission[]>([]);
  const [transportStatus, setTransportStatus] = useState<CmsEmailTransportStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSubmissions = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch('/api/admin/cms/contact-submissions', {
          headers: { 'x-cms-role': 'super_admin' }
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('application/json')) {
          setLoadError(
            'Unable to reach the Contact Inquiries backend API. Ensure the Node.js server (app.cjs) is running.'
          );
          return;
        }
        const json = await res.json();
        if (json.ok) {
          const list: CmsContactSubmission[] = json.submissions || json.data?.contactSubmissions || [];
          setSubmissions(list);
          setTransportStatus(json.emailTransportStatus || json.data?.emailTransportStatus || null);
          onUnreadCountChange?.(list.filter((m) => m.status === 'new').length);
        } else {
          setLoadError(json.error || 'Failed to load contact inquiries.');
        }
      } catch {
        setLoadError('Network error loading contact inquiries.');
        showToast('Failed to load contact inquiries.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onUnreadCountChange, showToast]
  );

  useEffect(() => {
    void loadSubmissions(false);
  }, [loadSubmissions]);

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-10">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-rose-600" />
            <span>Contact Inquiries</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            View, search, filter, and reply to Contact Us submissions delivered to{' '}
            <span className="font-mono font-semibold text-slate-700">support@banglaxpress.store</span>.
          </p>
        </div>
      </div>

      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSubmissions(true)}
            className="px-3 py-1 rounded-lg bg-white border border-rose-300 font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-rose-600" />
          <p className="text-xs font-semibold">Loading customer inquiries...</p>
        </div>
      ) : (
        <CustomerMessagesPanel
          submissions={submissions}
          emailTransportStatus={transportStatus}
          onBootstrapUpdate={(nextBootstrap) => {
            const list = nextBootstrap.contactSubmissions || [];
            setSubmissions(list);
            if (nextBootstrap.emailTransportStatus) {
              setTransportStatus(nextBootstrap.emailTransportStatus);
            }
            onUnreadCountChange?.(list.filter((m) => m.status === 'new').length);
          }}
          onRefresh={() => loadSubmissions(true)}
          isRefreshing={refreshing}
          showToast={showToast}
        />
      )}
    </div>
  );
};
