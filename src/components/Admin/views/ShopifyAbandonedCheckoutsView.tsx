import React, { useState, useEffect, useMemo } from 'react';
import {
  ShoppingCart,
  Mail,
  Send,
  Search,
  CheckCircle,
  Clock,
  AlertCircle,
  DollarSign,
  Eye,
  Trash2,
  RefreshCw,
  User,
  X,
  CalendarClock,
  FileText,
  Copy,
  Check,
  SlidersHorizontal,
  Play,
  FlaskConical,
  CheckCheck
} from 'lucide-react';
import {
  AbandonedCart,
  AbandonedCartSchedulerConfig,
  CartItem,
  Coupon
} from '../../../types';
import {
  getStoredAbandonedCarts,
  getAbandonedSchedulerConfig,
  saveAbandonedSchedulerConfig,
  runAbandonedCartScan,
  recordRecoveryEmailSent,
  scheduleRecoveryEmail,
  markCartRecoveredById,
  deleteAbandonedCartRecord,
  isCartOverThreshold,
  getCartIdleDurationMs,
  formatIdleDuration,
  buildRecoveryEmailDraft,
  createSimulatedOver2hCart,
  BX_CART_LAST_ACTIVITY_KEY
} from '../../../utils/abandonedCartManager';
import { EmailTemplateModal, RecoveryEmailPayload } from './EmailTemplateModal';

interface ShopifyAbandonedCheckoutsViewProps {
  onAddCoupon?: (coupon: Coupon) => void;
  showToast: (msg: string) => void;
  storefrontCart?: CartItem[];
}

type CartFilterTab =
  | 'all'
  | 'over_threshold'
  | 'unrecovered'
  | 'scheduled'
  | 'email_sent'
  | 'recovered';

export const ShopifyAbandonedCheckoutsView: React.FC<ShopifyAbandonedCheckoutsViewProps> = ({
  onAddCoupon,
  showToast,
  storefrontCart = []
}) => {
  const [schedulerConfig, setSchedulerConfig] = useState<AbandonedCartSchedulerConfig>(() =>
    getAbandonedSchedulerConfig()
  );
  const [carts, setCarts] = useState<AbandonedCart[]>(() => {
    const cfg = getAbandonedSchedulerConfig();
    if (cfg.enabled) {
      return runAbandonedCartScan().carts;
    }
    return getStoredAbandonedCarts();
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CartFilterTab>('all');
  const [selectedCartForEmail, setSelectedCartForEmail] = useState<AbandonedCart | null>(null);
  const [inspectingCart, setInspectingCart] = useState<AbandonedCart | null>(null);
  const [copiedCartId, setCopiedCartId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Sync with storage changes + periodic 30s background scheduler scan
  useEffect(() => {
    const handleUpdate = () => {
      setCarts(getStoredAbandonedCarts());
      setSchedulerConfig(getAbandonedSchedulerConfig());
      setNowMs(Date.now());
    };
    window.addEventListener('abandoned_carts_updated', handleUpdate);

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
      const cfg = getAbandonedSchedulerConfig();
      if (cfg.enabled) {
        const result = runAbandonedCartScan();
        setCarts(result.carts);
        setSchedulerConfig(result.config);
      }
    }, 30000);

    return () => {
      window.removeEventListener('abandoned_carts_updated', handleUpdate);
      window.clearInterval(intervalId);
    };
  }, []);

  const thresholdHoursLabel = useMemo(() => {
    const mins = schedulerConfig.thresholdMinutes;
    if (mins % 60 === 0) {
      const hrs = mins / 60;
      return `${hrs} Hour${hrs === 1 ? '' : 's'}`;
    }
    return `${mins} mins`;
  }, [schedulerConfig.thresholdMinutes]);

  const overThresholdUnrecovered = useMemo(
    () =>
      carts.filter(
        (c) =>
          c.recoveryStatus === 'unrecovered' &&
          isCartOverThreshold(c, schedulerConfig.thresholdMinutes, nowMs)
      ),
    [carts, schedulerConfig.thresholdMinutes, nowMs]
  );

  const totalAbandonedValue = carts.reduce((acc, c) => acc + c.subtotal, 0);
  const overThresholdValue = overThresholdUnrecovered.reduce((acc, c) => acc + c.subtotal, 0);
  const scheduledCount = carts.filter((c) => c.recoveryStatus === 'scheduled').length;
  const emailsSentCount = carts.filter((c) => c.recoveryStatus === 'email_sent').length;
  const recoveredCount = carts.filter((c) => c.recoveryStatus === 'recovered').length;
  const recoveredValue = carts
    .filter((c) => c.recoveryStatus === 'recovered')
    .reduce((acc, c) => acc + c.subtotal, 0);

  const filteredCarts = useMemo(() => {
    return carts.filter((cart) => {
      if (statusFilter === 'over_threshold') {
        if (
          cart.recoveryStatus !== 'unrecovered' ||
          !isCartOverThreshold(cart, schedulerConfig.thresholdMinutes, nowMs)
        ) {
          return false;
        }
      } else if (statusFilter !== 'all' && cart.recoveryStatus !== statusFilter) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchEmail = cart.email.toLowerCase().includes(q);
        const matchName = cart.customerName?.toLowerCase().includes(q);
        const matchPhone = cart.phone?.includes(q);
        const matchId = cart.id.toLowerCase().includes(q);
        const matchItems = cart.items.some((it) => it.name.toLowerCase().includes(q));
        return matchEmail || matchName || matchPhone || matchId || matchItems;
      }
      return true;
    });
  }, [carts, statusFilter, searchQuery, schedulerConfig.thresholdMinutes, nowMs]);

  const liveCartLastActivity = useMemo(() => {
    try {
      return localStorage.getItem(BX_CART_LAST_ACTIVITY_KEY);
    } catch {
      return null;
    }
  }, [storefrontCart, nowMs]);

  const handleUpdateConfig = (patch: Partial<AbandonedCartSchedulerConfig>) => {
    const next = saveAbandonedSchedulerConfig(patch);
    setSchedulerConfig(next);
    if (next.enabled) {
      const scan = runAbandonedCartScan();
      setCarts(scan.carts);
      setSchedulerConfig(scan.config);
    }
  };

  const handleRunManualScan = () => {
    const scan = runAbandonedCartScan();
    setCarts(scan.carts);
    setSchedulerConfig(scan.config);
    setNowMs(Date.now());
    showToast(
      `Scan complete: ${scan.eligibleOverThresholdCount} cart(s) left idle over ${thresholdHoursLabel}.`
    );
  };

  const handleBatchScheduleOverThreshold = () => {
    if (overThresholdUnrecovered.length === 0) {
      showToast(`No unrecovered carts over ${thresholdHoursLabel} right now.`);
      return;
    }
    const scheduledIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    let count = 0;
    overThresholdUnrecovered.forEach((cart) => {
      const pct = cart.recoveryDiscountPercent ?? schedulerConfig.defaultDiscountPercent;
      const code = cart.recoveryCouponCode || `RECOVER${pct}`;
      const draft = buildRecoveryEmailDraft(cart, pct, code);
      scheduleRecoveryEmail(cart.id, scheduledIso, {
        subject: cart.draftSubject || draft.subject,
        body: cart.draftBody || draft.body,
        couponCode: code,
        discountPct: pct
      });
      if (onAddCoupon) {
        onAddCoupon({
          code,
          title: `Abandoned Recovery (${pct}% OFF)`,
          discountType: 'percentage',
          amount: pct,
          minSpend: 500,
          description: `Auto-generated recovery coupon for abandoned cart > ${thresholdHoursLabel}`,
          status: 'active',
          usageLimit: 100,
          usageCount: 0,
          createdAt: new Date().toISOString()
        });
      }
      count += 1;
    });
    setCarts(getStoredAbandonedCarts());
    showToast(`Scheduled recovery email drafts for ${count} eligible cart(s)!`);
  };

  const handleSimulateOver2h = () => {
    const created = createSimulatedOver2hCart();
    setCarts(getStoredAbandonedCarts());
    setNowMs(Date.now());
    showToast(`Simulated >2h idle cart ${created.id} (${created.customerName}) with draft ready.`);
  };

  const ensureCouponActive = (couponCode: string, discountPct: number) => {
    if (onAddCoupon) {
      onAddCoupon({
        code: couponCode,
        title: `Abandoned Recovery (${discountPct}% OFF)`,
        discountType: 'percentage',
        amount: discountPct,
        minSpend: 500,
        description: `Recovery offer for abandoned cart idle > ${thresholdHoursLabel}`,
        status: 'active',
        usageLimit: 100,
        usageCount: 0,
        createdAt: new Date().toISOString()
      });
    }
  };

  const handleSendRecoveryEmail = (cartId: string, emailContent: RecoveryEmailPayload) => {
    const updated = recordRecoveryEmailSent(
      cartId,
      emailContent.couponCode,
      emailContent.discountPct,
      emailContent.subject,
      emailContent.body,
      emailContent.recipientEmail,
      emailContent.customerName
    );
    if (updated) {
      setCarts(getStoredAbandonedCarts());
      ensureCouponActive(emailContent.couponCode, emailContent.discountPct);
      showToast(`Recovery email sent to ${updated.email}!`);
    }
  };

  const handleScheduleRecoveryEmail = (
    cartId: string,
    scheduledSendAtIso: string,
    emailContent: RecoveryEmailPayload
  ) => {
    const updated = scheduleRecoveryEmail(cartId, scheduledSendAtIso, emailContent);
    if (updated) {
      setCarts(getStoredAbandonedCarts());
      ensureCouponActive(emailContent.couponCode, emailContent.discountPct);
      showToast(
        `Scheduled recovery email for ${updated.email} at ${new Date(
          scheduledSendAtIso
        ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      );
    }
  };

  const handleQuickCopyDraft = async (cart: AbandonedCart) => {
    const pct = cart.recoveryDiscountPercent ?? schedulerConfig.defaultDiscountPercent;
    const code = cart.recoveryCouponCode || `RECOVER${pct}`;
    const generated = buildRecoveryEmailDraft(cart, pct, code);
    const subject = cart.draftSubject || generated.subject;
    const body = cart.draftBody || generated.body;
    const fullText = `To: ${cart.email}\nSubject: ${subject}\n\n${body}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(fullText);
      }
    } catch {
      // ignore clipboard errors
    }
    setCopiedCartId(cart.id);
    showToast(`Draft email template for ${cart.id} copied to clipboard!`);
    setTimeout(() => setCopiedCartId((prev) => (prev === cart.id ? null : prev)), 2000);
  };

  const handleMarkRecovered = (cartId: string) => {
    const updated = markCartRecoveredById(cartId);
    if (updated) {
      setCarts(getStoredAbandonedCarts());
      showToast(`${cartId} marked as recovered.`);
    }
  };

  const handleDeleteRecord = (cartId: string) => {
    deleteAbandonedCartRecord(cartId);
    setCarts(getStoredAbandonedCarts());
    setConfirmDeleteId(null);
    showToast('Abandoned cart record deleted.');
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg font-bold text-gray-900">Abandoned Cart Recovery Scheduler</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
              {overThresholdUnrecovered.length} Over {thresholdHoursLabel}
            </span>
            {storefrontCart.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                Live Cart Active ({storefrontCart.reduce((s, it) => s + it.quantity, 0)} items
                {liveCartLastActivity
                  ? ` • ${formatIdleDuration(getCartIdleDurationMs(liveCartLastActivity, nowMs))}`
                  : ''}
                )
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Detects storefront carts and checkout sessions left idle for over{' '}
            <strong className="text-gray-700">{thresholdHoursLabel}</strong> and prepares
            ready-to-send recovery email drafts with discount incentives.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSimulateOver2h}
            className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Create a sample cart item left idle for > 2 hours to test recovery workflow"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Simulate &gt;2h Cart</span>
          </button>

          <button
            type="button"
            onClick={handleRunManualScan}
            className="px-3.5 py-1.5 rounded-lg bg-[#1a1a1a] hover:bg-[#303030] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-300" />
            <span>Scan Carts (&gt; {thresholdHoursLabel})</span>
          </button>
        </div>
      </div>

      {/* Scheduler Configuration Panel */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <span>2-Hour Abandonment Detection &amp; Draft Scheduler</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    schedulerConfig.enabled
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {schedulerConfig.enabled ? 'Scheduler Active' : 'Paused'}
                </span>
              </h2>
              <p className="text-[11px] text-gray-500">
                Flags carts left unattended past your threshold and pre-generates customer recovery
                email templates.
                {schedulerConfig.lastScanAt && (
                  <span className="ml-1.5 font-mono text-gray-400">
                    Last scan: {new Date(schedulerConfig.lastScanAt).toLocaleTimeString()}
                  </span>
                )}
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer select-none self-start md:self-auto">
            <span className="text-xs font-semibold text-gray-700">Auto-Detect Idle Carts</span>
            <button
              type="button"
              role="switch"
              aria-checked={schedulerConfig.enabled}
              onClick={() => handleUpdateConfig({ enabled: !schedulerConfig.enabled })}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                schedulerConfig.enabled ? 'bg-emerald-600' : 'bg-gray-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  schedulerConfig.enabled ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end text-xs">
          {/* Threshold Selector */}
          <div>
            <label className="font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-rose-500" />
              <span>Abandonment Threshold Window</span>
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { label: '1h', mins: 60 },
                { label: '2h (Default)', mins: 120 },
                { label: '4h', mins: 240 },
                { label: '24h', mins: 1440 }
              ].map((preset) => (
                <button
                  key={preset.mins}
                  type="button"
                  onClick={() => handleUpdateConfig({ thresholdMinutes: preset.mins })}
                  className={`px-2.5 py-1.5 rounded-lg border font-semibold transition-colors cursor-pointer ${
                    schedulerConfig.thresholdMinutes === preset.mins
                      ? 'bg-gray-900 text-white border-gray-900'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <div className="flex items-center gap-1 ml-auto">
                <input
                  type="number"
                  min={5}
                  max={10080}
                  value={schedulerConfig.thresholdMinutes}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v >= 5) {
                      handleUpdateConfig({ thresholdMinutes: v });
                    }
                  }}
                  className="w-16 px-2 py-1.5 border border-gray-300 rounded-lg font-mono text-xs text-center outline-none focus:border-gray-900"
                  aria-label="Custom abandonment threshold in minutes"
                />
                <span className="text-[11px] text-gray-500">min</span>
              </div>
            </div>
          </div>

          {/* Default Discount Incentive */}
          <div>
            <label className="font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-500" />
              <span>Default Draft Recovery Incentive</span>
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[5, 10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleUpdateConfig({ defaultDiscountPercent: pct })}
                  className={`py-1.5 rounded-lg border font-bold transition-colors cursor-pointer ${
                    schedulerConfig.defaultDiscountPercent === pct
                      ? 'bg-rose-50 border-rose-500 text-rose-700'
                      : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {pct}% OFF
                </button>
              ))}
            </div>
          </div>

          {/* Batch Queue Action */}
          <div className="flex flex-col sm:flex-row md:justify-end items-stretch sm:items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-gray-600 cursor-pointer mr-1">
              <input
                type="checkbox"
                checked={schedulerConfig.autoGenerateDrafts}
                onChange={(e) => handleUpdateConfig({ autoGenerateDrafts: e.target.checked })}
                className="rounded border-gray-300 text-rose-600 focus:ring-rose-500"
              />
              <span>Auto-build drafts</span>
            </label>
            <button
              type="button"
              onClick={handleBatchScheduleOverThreshold}
              disabled={overThresholdUnrecovered.length === 0}
              className={`px-3.5 py-2 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-colors ${
                overThresholdUnrecovered.length > 0
                  ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
                  : 'bg-gray-100 text-gray-400 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Schedule All &gt;{thresholdHoursLabel} ({overThresholdUnrecovered.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metrics Dashboard Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-rose-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-medium text-gray-500">
              Over {thresholdHoursLabel} Eligible
            </span>
            <div className="text-xl font-bold text-gray-900">{overThresholdUnrecovered.length}</div>
            <span className="text-[10px] text-rose-600 font-semibold">
              ৳{overThresholdValue.toLocaleString()} ready to recover
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-medium text-gray-500">At-Risk Pipeline</span>
            <div className="text-xl font-bold text-gray-900">
              ৳{totalAbandonedValue.toLocaleString()}
            </div>
            <span className="text-[10px] text-gray-400">{carts.length} total tracked carts</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-medium text-gray-500">Scheduled &amp; Sent</span>
            <div className="text-xl font-bold text-gray-900">
              {scheduledCount + emailsSentCount}
            </div>
            <span className="text-[10px] text-blue-600 font-medium">
              {scheduledCount} scheduled • {emailsSentCount} sent
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-medium text-gray-500">Recovered Revenue</span>
            <div className="text-xl font-bold text-emerald-600">
              ৳{recoveredValue.toLocaleString()}
            </div>
            <span className="text-[10px] text-emerald-700 font-bold">
              {recoveredCount} Orders Completed
            </span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer email, product, ID..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-gray-900"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs overflow-x-auto pb-1 sm:pb-0 max-w-full">
          {(
            [
              { id: 'all', label: `All (${carts.length})` },
              {
                id: 'over_threshold',
                label: `> ${thresholdHoursLabel} Eligible (${overThresholdUnrecovered.length})`
              },
              { id: 'unrecovered', label: 'Unrecovered' },
              { id: 'scheduled', label: `Scheduled (${scheduledCount})` },
              { id: 'email_sent', label: 'Email Sent' },
              { id: 'recovered', label: 'Recovered' }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? tab.id === 'over_threshold'
                    ? 'bg-rose-600 text-white'
                    : 'bg-gray-900 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Abandoned Carts Table */}
      <div className="border border-gray-200 rounded-xl overflow-x-auto shadow-xs bg-white">
        <table className="w-full text-left text-xs text-gray-600">
          <thead className="bg-gray-50 text-gray-700 font-bold border-b border-gray-200 uppercase text-[10.5px]">
            <tr>
              <th className="p-3.5">Cart ID &amp; Idle Time</th>
              <th className="p-3.5">Customer &amp; Email</th>
              <th className="p-3.5">Items Left in Cart</th>
              <th className="p-3.5">Subtotal</th>
              <th className="p-3.5">Recovery &amp; Draft Status</th>
              <th className="p-3.5 text-right">Recovery Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-medium">
            {filteredCarts.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-gray-400">
                  <ShoppingCart className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p>No abandoned carts match the current filter</p>
                </td>
              </tr>
            ) : (
              filteredCarts.map((cart) => {
                const idleMs = getCartIdleDurationMs(cart, nowMs);
                const idleLabel = formatIdleDuration(idleMs);
                const overThreshold = isCartOverThreshold(
                  cart,
                  schedulerConfig.thresholdMinutes,
                  nowMs
                );
                const isGuestEmail = cart.email.endsWith('@storefront.local');

                return (
                  <tr
                    key={cart.id}
                    className={`transition-colors ${
                      overThreshold && cart.recoveryStatus === 'unrecovered'
                        ? 'bg-rose-50/35 hover:bg-rose-50/60'
                        : 'hover:bg-gray-50/70'
                    }`}
                  >
                    {/* ID, Source & Idle Duration */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-gray-900">{cart.id}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-gray-100 text-gray-600">
                          {cart.source === 'cart' ? 'Cart' : 'Checkout'}
                        </span>
                      </div>
                      <div className="mt-1">
                        {overThreshold && cart.recoveryStatus !== 'recovered' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                            <Clock className="w-3 h-3" />
                            Idle {idleLabel} (&gt;{thresholdHoursLabel})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] text-gray-500">
                            <Clock className="w-3 h-3 text-gray-400" />
                            Idle {idleLabel}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Customer Details */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5 font-bold text-gray-900">
                        <User className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        <span>{cart.customerName || 'Anonymous Shopper'}</span>
                      </div>
                      <div
                        className={`flex items-center gap-1.5 font-mono text-[11px] mt-0.5 ${
                          isGuestEmail ? 'text-amber-600' : 'text-rose-600'
                        }`}
                      >
                        <Mail className="w-3 h-3 shrink-0" />
                        <span>{isGuestEmail ? 'Guest cart (assign email in draft)' : cart.email}</span>
                      </div>
                      {cart.phone && (
                        <span className="text-[10px] text-gray-400 block font-mono">
                          Phone: {cart.phone}
                        </span>
                      )}
                    </td>

                    {/* Items Preview */}
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5">
                        <div className="flex -space-x-2 overflow-hidden">
                          {cart.items.slice(0, 3).map((it, idx) => (
                            <img
                              key={idx}
                              src={it.image}
                              alt={it.name}
                              className="inline-block h-7 w-7 rounded-md ring-2 ring-white object-cover bg-gray-100"
                              title={it.name}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] text-gray-700 font-semibold ml-1">
                          {cart.items.reduce((s, it) => s + it.quantity, 0)} item(s)
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectingCart(cart)}
                          className="p-1 hover:bg-gray-100 rounded text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
                          title="Inspect cart items"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {cart.items[0] && (
                        <p className="text-[10px] text-gray-400 truncate max-w-[180px] mt-0.5">
                          {cart.items[0].name}
                          {cart.items.length > 1 ? ` +${cart.items.length - 1} more` : ''}
                        </p>
                      )}
                    </td>

                    {/* Cart Subtotal */}
                    <td className="p-3.5">
                      <span className="font-bold text-rose-600 font-mono text-xs">
                        ৳{cart.subtotal.toLocaleString()}
                      </span>
                    </td>

                    {/* Recovery & Draft Status */}
                    <td className="p-3.5">
                      {cart.recoveryStatus === 'recovered' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle className="w-3 h-3 text-emerald-600" />
                          Recovered
                        </span>
                      ) : cart.recoveryStatus === 'scheduled' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            <CalendarClock className="w-3 h-3 text-indigo-600" />
                            Scheduled
                          </span>
                          {cart.scheduledSendAt && (
                            <span className="text-[10px] text-gray-500 font-mono block mt-0.5">
                              {new Date(cart.scheduledSendAt).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                          )}
                        </div>
                      ) : cart.recoveryStatus === 'email_sent' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                            <Mail className="w-3 h-3 text-blue-600" />
                            Email Sent ({cart.recoveryEmailCount || 1})
                          </span>
                          {cart.recoveryCouponCode && (
                            <span className="text-[10px] text-gray-500 font-mono block mt-0.5">
                              Code: {cart.recoveryCouponCode}
                            </span>
                          )}
                        </div>
                      ) : overThreshold ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <FileText className="w-3 h-3 text-amber-600" />
                            Draft Ready
                          </span>
                          <span className="text-[10px] text-rose-600 font-semibold block mt-0.5">
                            Left &gt; {thresholdHoursLabel}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700 border border-gray-200">
                            <AlertCircle className="w-3 h-3 text-gray-500" />
                            Monitoring
                          </span>
                          <span className="text-[10px] text-gray-400 block mt-0.5">
                            Triggers at {thresholdHoursLabel}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickCopyDraft(cart)}
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            copiedCartId === cart.id
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'border-gray-200 text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                          }`}
                          title="Copy draft recovery email template"
                        >
                          {copiedCartId === cart.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={cart.recoveryStatus === 'recovered'}
                          onClick={() => setSelectedCartForEmail(cart)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all ${
                            cart.recoveryStatus === 'recovered'
                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                              : overThreshold
                              ? 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white cursor-pointer'
                              : 'bg-gray-900 hover:bg-black text-white cursor-pointer'
                          }`}
                          title="Open editable draft email template and recovery scheduler"
                        >
                          <Send className="w-3 h-3" />
                          <span>Draft Recovery Email</span>
                        </button>

                        {cart.recoveryStatus !== 'recovered' && (
                          <button
                            type="button"
                            onClick={() => handleMarkRecovered(cart.id)}
                            className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Mark cart as recovered"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {confirmDeleteId === cart.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(cart.id)}
                            className="px-2 py-1 rounded-md bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(cart.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                            title="Delete record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Cart Items Details Inspector Modal */}
      {inspectingCart && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setInspectingCart(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl relative border border-gray-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900 text-sm">
                  Cart Items: {inspectingCart.id}
                </h3>
                <p className="text-xs text-rose-600 font-mono">{inspectingCart.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCart(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
              {inspectingCart.items.map((item, idx) => (
                <div key={idx} className="py-2.5 flex items-center gap-3">
                  <img
                    src={item.image}
                    alt={item.name}
                    className="w-12 h-12 object-cover rounded-lg border border-gray-200"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-gray-900 truncate">{item.name}</p>
                    <p className="text-[11px] text-gray-500">
                      Qty: {item.quantity} {item.color ? `• Color: ${item.color}` : ''}
                    </p>
                    <p className="text-xs font-bold text-rose-600 font-mono mt-0.5">
                      ৳{(item.price * item.quantity).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700">Subtotal:</span>
              <span className="text-sm font-black text-rose-600 font-mono">
                ৳{inspectingCart.subtotal.toLocaleString()}
              </span>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInspectingCart(null)}
                className="px-4 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspectingCart;
                  setInspectingCart(null);
                  setSelectedCartForEmail(target);
                }}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Open Draft Email</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Template Email & Scheduler Modal */}
      <EmailTemplateModal
        isOpen={Boolean(selectedCartForEmail)}
        onClose={() => setSelectedCartForEmail(null)}
        cart={selectedCartForEmail}
        defaultDiscountPercent={schedulerConfig.defaultDiscountPercent}
        onSendEmail={handleSendRecoveryEmail}
        onScheduleEmail={handleScheduleRecoveryEmail}
      />
    </div>
  );
};
