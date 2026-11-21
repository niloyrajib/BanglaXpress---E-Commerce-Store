import React, { useState, useEffect } from 'react';
import {
  X,
  Send,
  Mail,
  MessageSquare,
  CheckCircle2,
  RefreshCw,
  Phone,
  Sparkles,
  RotateCcw,
  AlertCircle,
  Truck
} from 'lucide-react';
import { Order, OrderStatus } from '../../../types';
import {
  NotificationChannel,
  ORDER_STATUS_LABELS,
  buildOrderStatusTemplates,
  buildNotificationTimelineEntry
} from '../../../utils/orderNotificationManager';

interface CustomerNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  onDispatchNotification: (payload: {
    orderId: string;
    channel: NotificationChannel;
    targetStatus: OrderStatus;
    applyStatusChange: boolean;
    phone: string;
    email: string;
    smsText: string;
    emailSubject: string;
    emailBody: string;
    timelineEntry: {
      status: OrderStatus;
      title: string;
      description: string;
      timestamp: string;
      completed: boolean;
    };
  }) => void;
}

export const CustomerNotificationModal: React.FC<CustomerNotificationModalProps> = ({
  isOpen,
  onClose,
  order,
  onDispatchNotification
}) => {
  const [channel, setChannel] = useState<NotificationChannel>('both');
  const [language, setLanguage] = useState<'bn' | 'en'>('bn');
  const [targetStatus, setTargetStatus] = useState<OrderStatus>('confirmed');
  const [applyStatusChange, setApplyStatusChange] = useState<boolean>(true);
  const [phone, setPhone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [smsText, setSmsText] = useState<string>('');
  const [emailSubject, setEmailSubject] = useState<string>('');
  const [emailBody, setEmailBody] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isSent, setIsSent] = useState<boolean>(false);

  // Sync fields whenever modal opens with an order
  useEffect(() => {
    if (!isOpen || !order) return;
    const initialStatus = order.status;
    setTargetStatus(initialStatus);
    setApplyStatusChange(false);
    setPhone(order.phone || '');
    const fallbackEmail =
      order.customerEmail ||
      `${(order.customerName || 'customer')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '') || 'customer'}@gmail.com`;
    setEmail(fallbackEmail);
    setFormError('');
    setIsSent(false);
    setIsSending(false);

    const tpl = buildOrderStatusTemplates(order, initialStatus, language);
    setSmsText(tpl.smsText);
    setEmailSubject(tpl.emailSubject);
    setEmailBody(tpl.emailBody);
  }, [isOpen, order]);

  if (!isOpen || !order) return null;

  const handleStatusOrLanguageChange = (nextStatus: OrderStatus, nextLang: 'bn' | 'en') => {
    setTargetStatus(nextStatus);
    setLanguage(nextLang);
    if (nextStatus !== order.status) {
      setApplyStatusChange(true);
    }
    const tpl = buildOrderStatusTemplates(order, nextStatus, nextLang);
    setSmsText(tpl.smsText);
    setEmailSubject(tpl.emailSubject);
    setEmailBody(tpl.emailBody);
  };

  const handleResetTemplate = () => {
    const tpl = buildOrderStatusTemplates(order, targetStatus, language);
    setSmsText(tpl.smsText);
    setEmailSubject(tpl.emailSubject);
    setEmailBody(tpl.emailBody);
  };

  const insertTokenToSms = (token: string) => {
    setSmsText((prev) => `${prev.trim()} ${token}`.trim());
  };

  // SMS character & segment calculation (Unicode Bangla uses 70 chars/segment, GSM uses 160)
  const hasNonAscii = /[^\x00-\x7F]/.test(smsText);
  const charsPerSegment = hasNonAscii ? 70 : 160;
  const smsSegments = Math.max(1, Math.ceil(smsText.length / charsPerSegment));

  const handleTriggerSend = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const needsSms = channel === 'both' || channel === 'sms';
    const needsEmail = channel === 'both' || channel === 'email';

    if (needsSms && phone.replace(/[^0-9+]/g, '').length < 10) {
      setFormError('SMS পাঠাতে অনুগ্রহ করে একটি সঠিক মোবাইল নম্বর দিন।');
      return;
    }

    if (needsSms && !smsText.trim()) {
      setFormError('SMS মেসেজ খালি রাখা যাবে না।');
      return;
    }

    if (needsEmail && (!email.trim() || !email.includes('@'))) {
      setFormError('Email পাঠাতে অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।');
      return;
    }

    if (needsEmail && (!emailSubject.trim() || !emailBody.trim())) {
      setFormError('ইমেইল সাবজেক্ট এবং বার্তা পূরণ করুন।');
      return;
    }

    setIsSending(true);

    setTimeout(() => {
      const timelineEntry = buildNotificationTimelineEntry({
        status: targetStatus,
        channel,
        phone: phone.trim(),
        email: email.trim(),
        smsText: smsText.trim(),
        emailSubject: emailSubject.trim()
      });

      setIsSending(false);
      setIsSent(true);

      onDispatchNotification({
        orderId: order.id,
        channel,
        targetStatus,
        applyStatusChange,
        phone: phone.trim(),
        email: email.trim(),
        smsText: smsText.trim(),
        emailSubject: emailSubject.trim(),
        emailBody: emailBody.trim(),
        timelineEntry
      });

      setTimeout(() => {
        setIsSent(false);
        onClose();
      }, 1100);
    }, 550);
  };

  const cleanOrderId = order.id.startsWith('#') ? order.id : `#${order.id}`;
  const trackingId = order.trackingNumber || `EXP-${order.id.replace('#', '')}`;
  const courierName = order.courierName || 'Steadfast Courier';

  return (
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl relative animate-in fade-in zoom-in-95 duration-200 overflow-hidden border border-gray-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="bg-[#1a1a1a] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  Customer Email & SMS Status Update
                </h2>
                <span className="text-[11px] bg-white/10 text-amber-300 px-2 py-0.5 rounded-md font-mono font-bold">
                  {cleanOrderId}
                </span>
              </div>
              <p className="text-xs text-gray-400 truncate mt-0.5">
                {order.customerName} • ৳{order.total.toLocaleString()} ({order.items.length} item{order.items.length > 1 ? 's' : ''})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isSent ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto animate-bounce">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-gray-900">
              {channel === 'both'
                ? 'SMS & Email Update Dispatched!'
                : channel === 'sms'
                ? 'SMS Status Update Dispatched!'
                : 'Email Status Update Dispatched!'}
            </h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
              Status update (<strong className="text-gray-800">{ORDER_STATUS_LABELS[targetStatus].en}</strong>) sent for order{' '}
              <span className="font-mono font-bold text-gray-700">{cleanOrderId}</span>
              {channel !== 'email' ? ` to ${phone}` : ''}
              {channel === 'both' ? ' and ' : ''}
              {channel !== 'sms' ? ` ${email}` : ''}. Logged in order timeline.
            </p>
          </div>
        ) : (
          <form onSubmit={handleTriggerSend} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Channel & Language Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-gray-50 p-3.5 rounded-xl border border-gray-200">
              <div className="sm:col-span-7 space-y-1.5">
                <span className="font-bold text-gray-700 block text-[11px] uppercase tracking-wider">
                  Notification Channel
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChannel('both')}
                    className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'both'
                        ? 'bg-[#1a1a1a] text-white border-[#1a1a1a] shadow-xs'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Both</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('sms')}
                    className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'sms'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('email')}
                    className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'email'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-5 space-y-1.5">
                <span className="font-bold text-gray-700 block text-[11px] uppercase tracking-wider">
                  Template Language
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStatusOrLanguageChange(targetStatus, 'bn')}
                    className={`py-2 px-3 rounded-lg border font-bold transition-all cursor-pointer ${
                      language === 'bn'
                        ? 'bg-rose-50 border-rose-500 text-rose-700 shadow-2xs'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    বাংলা (BN)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusOrLanguageChange(targetStatus, 'en')}
                    className={`py-2 px-3 rounded-lg border font-bold transition-all cursor-pointer ${
                      language === 'en'
                        ? 'bg-rose-50 border-rose-500 text-rose-700 shadow-2xs'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
              </div>
            </div>

            {/* Target Status & Recipient Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Status Update Type</label>
                <select
                  value={targetStatus}
                  onChange={(e) =>
                    handleStatusOrLanguageChange(e.target.value as OrderStatus, language)
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white font-bold text-gray-900 outline-none focus:border-gray-900 cursor-pointer"
                >
                  <option value="pending">Pending (অপেক্ষমান)</option>
                  <option value="confirmed">Confirmed (নিশ্চিত)</option>
                  <option value="processing">Processing (প্যাকিং)</option>
                  <option value="shipped">Shipped (কুরিয়ারে)</option>
                  <option value="delivered">Delivered (ডেলিভার্ড)</option>
                  <option value="cancelled">Cancelled (বাতিল)</option>
                </select>
                <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyStatusChange}
                    onChange={(e) => setApplyStatusChange(e.target.checked)}
                    className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>
                    {targetStatus === order.status
                      ? 'Keep current order status'
                      : `Also update order status to "${targetStatus}"`}
                  </span>
                </label>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3 h-3 text-blue-600" />
                  <span>Customer Phone (SMS)</span>
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={channel === 'email'}
                  placeholder="017XXXXXXXX"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-gray-900 outline-none focus:border-gray-900 disabled:bg-gray-100 disabled:text-gray-400"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1 flex items-center gap-1">
                  <Mail className="w-3 h-3 text-emerald-600" />
                  <span>Customer Email</span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={channel === 'sms'}
                  placeholder="customer@gmail.com"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-gray-900 outline-none focus:border-gray-900 disabled:bg-gray-100 disabled:text-gray-400"
                />
              </div>
            </div>

            {/* SMS Composer */}
            {(channel === 'both' || channel === 'sms') && (
              <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-blue-600" />
                    <span className="font-bold text-gray-900">SMS Message Content</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-mono text-gray-500 bg-white px-2 py-0.5 rounded border border-gray-200">
                      {smsText.length} chars • {smsSegments} SMS part{smsSegments > 1 ? 's' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleResetTemplate}
                      className="text-[11px] font-semibold text-blue-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={smsText}
                  onChange={(e) => setSmsText(e.target.value)}
                  className="w-full px-3 py-2 border border-blue-200 rounded-lg bg-white text-gray-900 outline-none focus:border-blue-600 leading-relaxed"
                />

                <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                  <span className="text-gray-500 font-medium">Quick insert:</span>
                  <button
                    type="button"
                    onClick={() => insertTokenToSms(`Track: ${trackingId}`)}
                    className="px-2 py-0.5 bg-white hover:bg-blue-50 border border-blue-200 rounded text-blue-700 font-semibold cursor-pointer"
                  >
                    + Tracking ID
                  </button>
                  <button
                    type="button"
                    onClick={() => insertTokenToSms(`Courier: ${courierName}`)}
                    className="px-2 py-0.5 bg-white hover:bg-blue-50 border border-blue-200 rounded text-blue-700 font-semibold cursor-pointer"
                  >
                    + Courier
                  </button>
                  <button
                    type="button"
                    onClick={() => insertTokenToSms(`Total: ৳${order.total.toLocaleString()}`)}
                    className="px-2 py-0.5 bg-white hover:bg-blue-50 border border-blue-200 rounded text-blue-700 font-semibold cursor-pointer"
                  >
                    + Total Bill
                  </button>
                </div>
              </div>
            )}

            {/* Email Composer & Branded Preview */}
            {(channel === 'both' || channel === 'email') && (
              <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                <div className="bg-gray-50 px-3.5 py-2.5 border-b border-gray-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-emerald-600" />
                    <span className="font-bold text-gray-900">Email Subject & Message</span>
                  </div>
                  <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    {ORDER_STATUS_LABELS[targetStatus].en}
                  </span>
                </div>

                <div className="p-3.5 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">Subject Line</label>
                    <input
                      type="text"
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 font-semibold outline-none focus:border-gray-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">Email Message Body</label>
                    <textarea
                      rows={5}
                      value={emailBody}
                      onChange={(e) => setEmailBody(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-gray-800 outline-none focus:border-gray-900 leading-relaxed"
                    />
                  </div>

                  {/* Mini Order Summary Attached inside Email Preview */}
                  <div className="bg-[#fafbfc] border border-gray-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <p className="font-bold text-gray-800">
                          {courierName} • <span className="font-mono">{trackingId}</span>
                        </p>
                        <p className="text-gray-500 truncate max-w-sm">
                          {order.items.map((it) => `${it.name} (×${it.quantity})`).join(', ')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-black text-rose-600 text-xs">
                        ৳{order.total.toLocaleString()}
                      </span>
                      <span className="block text-[10px] text-gray-500 uppercase">
                        {order.paymentStatus === 'paid' ? 'Paid' : `${order.paymentMethod} (Due)`}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="pt-3 border-t border-gray-200 flex items-center justify-between gap-2">
              <span className="text-[11px] text-gray-500 hidden sm:inline">
                Dispatched notifications are automatically recorded in the order timeline.
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-5 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] disabled:opacity-60 text-white font-bold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  {isSending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending Update...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {channel === 'both'
                          ? 'Send SMS & Email Update'
                          : channel === 'sms'
                          ? 'Send SMS Update'
                          : 'Send Email Update'}
                      </span>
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
