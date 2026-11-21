import React, { useEffect, useState } from 'react';
import {
  X,
  Send,
  Mail,
  CheckCircle,
  Sparkles,
  Clock,
  RefreshCw,
  Copy,
  Check,
  CalendarClock,
  FileText,
  Eye,
  RotateCcw
} from 'lucide-react';
import { AbandonedCart } from '../../../types';
import {
  buildRecoveryEmailDraft,
  formatIdleDuration,
  getCartIdleDurationMs
} from '../../../utils/abandonedCartManager';

export interface RecoveryEmailPayload {
  subject: string;
  body: string;
  couponCode: string;
  discountPct: number;
  recipientEmail: string;
  customerName: string;
}

interface EmailTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: AbandonedCart | null;
  defaultDiscountPercent?: number;
  onSendEmail: (cartId: string, emailContent: RecoveryEmailPayload) => void;
  onScheduleEmail?: (
    cartId: string,
    scheduledSendAtIso: string,
    emailContent: RecoveryEmailPayload
  ) => void;
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const EmailTemplateModal: React.FC<EmailTemplateModalProps> = ({
  isOpen,
  onClose,
  cart,
  defaultDiscountPercent = 10,
  onSendEmail,
  onScheduleEmail
}) => {
  const [activeMode, setActiveMode] = useState<'draft' | 'preview'>('draft');
  const [discountPct, setDiscountPct] = useState<number>(defaultDiscountPercent);
  const [couponCode, setCouponCode] = useState<string>(`RECOVER${defaultDiscountPercent}`);
  const [recipientEmail, setRecipientEmail] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [body, setBody] = useState<string>('');
  const [scheduledDateTime, setScheduledDateTime] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [completedMode, setCompletedMode] = useState<'sent' | 'scheduled' | null>(null);

  useEffect(() => {
    if (!isOpen || !cart) return;

    const initialPct = cart.recoveryDiscountPercent ?? defaultDiscountPercent;
    const initialCode = cart.recoveryCouponCode || `RECOVER${initialPct}`;
    const generated = buildRecoveryEmailDraft(cart, initialPct, initialCode);

    setActiveMode('draft');
    setDiscountPct(initialPct);
    setCouponCode(generated.couponCode);
    setRecipientEmail(cart.email || '');
    setCustomerName(cart.customerName || 'Valued Customer');
    setSubject(cart.draftSubject || generated.subject);
    setBody(cart.draftBody || generated.body);
    setScheduledDateTime(
      cart.scheduledSendAt
        ? toLocalDateTimeInputValue(new Date(cart.scheduledSendAt))
        : toLocalDateTimeInputValue(new Date(Date.now() + 60 * 60 * 1000))
    );
    setCopiedDraft(false);
    setIsSending(false);
    setCompletedMode(null);
  }, [isOpen, cart, defaultDiscountPercent]);

  if (!isOpen || !cart) return null;

  const idleDurationText = formatIdleDuration(getCartIdleDurationMs(cart));
  const isGuestPlaceholder = recipientEmail.endsWith('@storefront.local');

  const regenerateDraftWithDiscount = (pct: number, customCode?: string) => {
    const nextCode = customCode ?? `RECOVER${pct}`;
    setDiscountPct(pct);
    setCouponCode(nextCode);
    const updatedCart: AbandonedCart = {
      ...cart,
      customerName: customerName.trim() || cart.customerName,
      email: recipientEmail.trim() || cart.email
    };
    const draft = buildRecoveryEmailDraft(updatedCart, pct, nextCode);
    setSubject(draft.subject);
    setBody(draft.body);
  };

  const handleCopyFullDraft = async () => {
    const fullText = `To: ${recipientEmail}\nSubject: ${subject}\n\n${body}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(fullText);
      }
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2200);
    } catch {
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2200);
    }
  };

  const setQuickSchedulePreset = (offsetMinutes: number | 'tomorrow10am') => {
    if (offsetMinutes === 'tomorrow10am') {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(10, 0, 0, 0);
      setScheduledDateTime(toLocalDateTimeInputValue(tomorrow));
      return;
    }
    setScheduledDateTime(toLocalDateTimeInputValue(new Date(Date.now() + offsetMinutes * 60 * 1000)));
  };

  const buildPayload = (): RecoveryEmailPayload => ({
    subject: subject.trim(),
    body: body.trim(),
    couponCode: couponCode.trim() || `RECOVER${discountPct}`,
    discountPct,
    recipientEmail: recipientEmail.trim() || cart.email,
    customerName: customerName.trim() || 'Valued Customer'
  });

  const handleScheduleSend = () => {
    if (!onScheduleEmail) return;
    const parsedDate = new Date(scheduledDateTime);
    const scheduledIso = Number.isNaN(parsedDate.getTime())
      ? new Date(Date.now() + 60 * 60 * 1000).toISOString()
      : parsedDate.toISOString();

    setIsSending(true);
    setTimeout(() => {
      setIsSending(false);
      setCompletedMode('scheduled');
      onScheduleEmail(cart.id, scheduledIso, buildPayload());
      setTimeout(() => {
        setCompletedMode(null);
        onClose();
      }, 1100);
    }, 350);
  };

  const handleTriggerSend = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);

    setTimeout(() => {
      setIsSending(false);
      setCompletedMode('sent');
      onSendEmail(cart.id, buildPayload());
      setTimeout(() => {
        setCompletedMode(null);
        onClose();
      }, 1100);
    }, 500);
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    isGuestPlaceholder ? '' : recipientEmail
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl relative overflow-hidden border border-gray-200 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#1a1a1a] text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-amber-400 shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2 flex-wrap">
                <span>Draft Recovery Email</span>
                <span className="text-[10px] bg-rose-500/30 text-rose-200 px-2 py-0.5 rounded-full font-mono">
                  {cart.id}
                </span>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Left {idleDurationText} ago
                </span>
              </h2>
              <p className="text-xs text-gray-400 truncate mt-0.5">
                Recipient: <span className="text-white font-mono">{recipientEmail || 'Add email below'}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {completedMode ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-gray-900">
              {completedMode === 'scheduled'
                ? 'Recovery Email Scheduled!'
                : 'Recovery Email Dispatched!'}
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              {completedMode === 'scheduled' ? (
                <>
                  Scheduled for{' '}
                  <strong className="text-gray-800">
                    {new Date(scheduledDateTime).toLocaleString()}
                  </strong>{' '}
                  with coupon <strong>{couponCode}</strong> ({discountPct}% OFF).
                </>
              ) : (
                <>
                  Template with coupon code <strong>{couponCode}</strong> ({discountPct}% OFF) was
                  sent to <span className="font-mono text-gray-700">{recipientEmail}</span>.
                </>
              )}
            </p>
          </div>
        ) : (
          <form onSubmit={handleTriggerSend} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
            {/* Customer & Recipient Info */}
            <div className="bg-gray-50 p-3.5 rounded-xl border border-gray-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-semibold text-gray-900 outline-none focus:border-gray-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                  Customer Email {isGuestPlaceholder ? '(Guest Session)' : ''}
                </label>
                <input
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className={`w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs font-mono outline-none focus:border-gray-900 ${
                    isGuestPlaceholder ? 'border-amber-400 text-amber-800' : 'border-gray-300 text-gray-900'
                  }`}
                />
              </div>
              <div className="sm:text-right">
                <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider block">
                  Abandoned Cart Value
                </span>
                <span className="text-base font-black font-mono text-rose-600">
                  ৳{cart.subtotal.toLocaleString()}
                </span>
                <span className="block text-[10px] text-gray-500">
                  {cart.items.reduce((s, it) => s + it.quantity, 0)} item(s) • Idle {idleDurationText}
                </span>
              </div>
            </div>

            {/* Incentive Selection + Mode Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="font-bold text-gray-700 mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Recovery Discount Coupon</span>
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[5, 10, 15, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => regenerateDraftWithDiscount(pct)}
                      className={`py-1.5 px-2 rounded-lg border text-center transition-all cursor-pointer ${
                        discountPct === pct
                          ? 'bg-rose-50 border-rose-500 text-rose-700 font-bold shadow-xs'
                          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span className="block text-[11px] font-black">{pct}% OFF</span>
                      <span className="text-[9.5px] font-mono text-gray-400">RECOVER{pct}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center bg-gray-100 p-1 rounded-lg border border-gray-200 self-start sm:self-end">
                <button
                  type="button"
                  onClick={() => setActiveMode('draft')}
                  className={`px-3 py-1.5 rounded-md font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeMode === 'draft'
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Draft Editor</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('preview')}
                  className={`px-3 py-1.5 rounded-md font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeMode === 'preview'
                      ? 'bg-white text-gray-900 shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Email Preview</span>
                </button>
              </div>
            </div>

            {/* Subject Line */}
            <div>
              <label className="block font-bold text-gray-700 mb-1">Email Subject Line</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-gray-900 bg-white font-medium text-gray-900"
              />
            </div>

            {activeMode === 'draft' ? (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-gray-700">
                    Draft Email Body (Editable Template)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => regenerateDraftWithDiscount(discountPct, couponCode)}
                      className="text-[11px] font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Draft</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyFullDraft}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                        copiedDraft
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {copiedDraft ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied Draft</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Draft</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={10}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full p-3 border border-gray-300 rounded-xl outline-none focus:border-gray-900 bg-white font-sans text-xs leading-relaxed text-gray-800"
                />
              </div>
            ) : (
              /* Branded HTML Preview */
              <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-xs">
                <div className="bg-[#f8f9fa] border-b border-gray-200 p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-rose-600 tracking-tight text-xs">BanglaXpress</span>
                    <span className="text-[10px] text-gray-400">| Cart Recovery Reminder</span>
                  </div>
                  <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-bold border border-emerald-200">
                    Idle {idleDurationText}
                  </span>
                </div>

                <div className="p-4 space-y-3 bg-[#fafbfc]">
                  <p className="text-gray-800 font-bold text-xs">{subject}</p>
                  <pre className="whitespace-pre-wrap font-sans text-[11.5px] text-gray-700 leading-relaxed bg-white p-3 rounded-lg border border-gray-200">
                    {body}
                  </pre>

                  <div className="bg-white p-3 rounded-lg border border-gray-200 space-y-2">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                      Items Waiting in Cart ({cart.items.length})
                    </p>
                    {cart.items.slice(0, 4).map((it, idx) => (
                      <div key={idx} className="flex items-center gap-2.5">
                        <img
                          src={it.image}
                          alt={it.name}
                          className="w-9 h-9 object-cover rounded-md border border-gray-100"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-900 truncate text-[11px]">{it.name}</p>
                          <p className="text-gray-500 text-[10px]">
                            Qty: {it.quantity} {it.color ? `• ${it.color}` : ''}
                          </p>
                        </div>
                        <span className="font-bold text-gray-900 font-mono text-[11px]">
                          ৳{(it.price * it.quantity).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200 rounded-lg p-3 text-center space-y-1">
                    <span className="text-[11px] font-bold text-rose-700 block">
                      Exclusive {discountPct}% Recovery Discount Code
                    </span>
                    <span className="inline-block font-mono font-bold text-sm bg-white px-3 py-1 rounded-md border border-dashed border-rose-300 text-rose-600">
                      {couponCode}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Schedule Recovery Dispatch Bar */}
            {onScheduleEmail && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5 text-[11px]">
                    <CalendarClock className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Schedule Follow-up Send Time</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setQuickSchedulePreset(15)}
                      className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      +15m
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickSchedulePreset(60)}
                      className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickSchedulePreset('tomorrow10am')}
                      className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Tomorrow 10 AM
                    </button>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="datetime-local"
                    value={scheduledDateTime}
                    onChange={(e) => setScheduledDateTime(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-800 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={handleScheduleSend}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Schedule Send</span>
                  </button>
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-200">
              <a
                href={mailtoHref}
                className="px-3 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold flex items-center gap-1.5 text-xs"
              >
                <Mail className="w-3.5 h-3.5 text-gray-500" />
                <span>Open in Mail App</span>
              </a>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-4 py-2 rounded-lg bg-[#1a1a1a] hover:bg-[#303030] text-white font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  {isSending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5 text-amber-300" />
                      <span>Send Recovery Email</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
