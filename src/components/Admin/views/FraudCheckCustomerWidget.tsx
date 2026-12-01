import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Copy,
  Sliders,
  Check,
  Info
} from 'lucide-react';
import {
  CustomerCourierFraudHistory,
  CourierIntegrationConfig,
  getEmptyCourierFraudHistory,
  fetchCustomerCourierFraudHistory,
  fetchAdminCourierConfigs,
  getStoredCourierConfigs
} from '../../../utils/courierIntegrations';

interface FraudCheckCustomerWidgetProps {
  initialPhone?: string;
  orderId?: string;
  customerName?: string;
  onNavigateToConfig?: (courierId?: string) => void;
  showToast?: (msg: string) => void;
}

export const FraudCheckCustomerWidget: React.FC<FraudCheckCustomerWidgetProps> = ({
  initialPhone = '',
  orderId,
  customerName,
  onNavigateToConfig,
  showToast = (_msg?: string) => {}
}) => {
  const [phoneNumber, setPhoneNumber] = useState(initialPhone);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CustomerCourierFraudHistory>(() =>
    getEmptyCourierFraudHistory(initialPhone)
  );
  const [configs, setConfigs] = useState<CourierIntegrationConfig[]>(() => getStoredCourierConfigs());
  const [copied, setCopied] = useState(false);

  const configuredCount = configs.filter((c) => c.configured).length;

  useEffect(() => {
    let active = true;
    fetchAdminCourierConfigs()
      .then((res) => {
        if (active && res.couriers) setConfigs(res.couriers);
      })
      .catch(() => {});
    if (initialPhone && initialPhone.trim().length >= 6) {
      setIsChecking(true);
      fetchCustomerCourierFraudHistory(initialPhone)
        .then((data) => {
          if (active) {
            setResult(data);
            setErrorMsg(null);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsChecking(false);
        });
    }
    return () => {
      active = false;
    };
  }, [initialPhone]);

  const handleCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!phoneNumber.trim() || phoneNumber.trim().length < 6) {
      setErrorMsg('অনুগ্রহ করে কাস্টমারের সঠিক ফোন নম্বর দিন');
      showToast('অনুগ্রহ করে কাস্টমারের ফোন নম্বর দিন');
      return;
    }
    setIsChecking(true);
    setErrorMsg(null);
    try {
      const data = await fetchCustomerCourierFraudHistory(phoneNumber);
      setResult(data);
      showToast(
        data.totalParcels > 0
          ? `অর্ডার হিস্ট্রি চেক সম্পন্ন (${data.ratio}% ডেলিভারি সফল)`
          : 'এই নম্বরে স্টোরে কোনো পূর্ববর্তী অর্ডার পাওয়া যায়নি'
      );
    } catch (err: any) {
      const msg = err?.message || 'ফ্রড চেক ডাটা লোড করতে ব্যর্থ হয়েছে';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setIsChecking(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(phoneNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    showToast('ফোন নম্বর কপি করা হয়েছে');
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm p-5 sm:p-6 space-y-5">
      <div className="text-center">
        <h3 className="text-lg sm:text-xl font-extrabold text-[#4338ca] tracking-tight">
          Check Customer Delivery History
        </h3>
        {customerName && (
          <p className="text-xs text-gray-500 mt-0.5">
            Customer: <span className="font-semibold text-gray-700">{customerName}</span>
            {orderId && <span className="font-mono ml-1.5 text-gray-400">• Order #{orderId}</span>}
          </p>
        )}
      </div>

      {/* Input Form with Check button */}
      <form onSubmit={handleCheck} className="flex flex-col sm:flex-row gap-2.5 items-stretch">
        <div className="relative flex-1">
          <input
            type="text"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="01XXXXXXXXX"
            className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-mono font-medium focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/40 focus:border-[#4f46e5] text-gray-900 bg-white"
          />
          {phoneNumber && (
            <button
              type="button"
              onClick={handleCopy}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-600 rounded-md transition-colors"
              title="Copy Phone"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={isChecking}
          className="px-6 py-2.5 bg-[#4f46e5] hover:bg-[#4338ca] active:scale-[0.98] text-white rounded-xl text-sm font-bold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-60"
        >
          {isChecking ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Checking...</span>
            </>
          ) : (
            <span>Check</span>
          )}
        </button>
      </form>

      {errorMsg && (
        <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-700 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Summary Score Header */}
      <div className="pt-2 text-center text-sm font-bold flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-gray-100">
        <span className="text-[#2563eb]">
          Total Parcels: <span className="font-extrabold">{result.totalParcels}</span>
        </span>
        <span className="text-gray-300">|</span>
        <span className="text-[#16a34a]">
          Delivered: <span className="font-extrabold">{result.delivered}</span>
        </span>
        <span className="text-gray-300">|</span>
        <span className="text-[#dc2626]">
          Cancelled: <span className="font-extrabold">{result.cancelled}</span>
        </span>
        <span className="text-gray-300">|</span>
        <span className="text-[#059669]">
          Ratio: <span className="font-extrabold">{result.ratio}%</span>
        </span>
      </div>

      {/* Breakdown Table */}
      <div className="overflow-x-auto border border-gray-100 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-gray-100 text-gray-500 font-semibold bg-gray-50/60">
              <th className="py-2.5 px-4 font-semibold text-gray-600">Courier</th>
              <th className="py-2.5 px-3 text-center font-semibold text-gray-600">Total Parcels</th>
              <th className="py-2.5 px-3 text-center font-semibold text-gray-600">Delivered</th>
              <th className="py-2.5 px-3 text-center font-semibold text-gray-600">Cancelled</th>
              <th className="py-2.5 px-4 text-right font-semibold text-gray-600">Ratio</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-medium">
            {result.breakdown.map((row) => {
              const renderCourierBrand = () => {
                if (row.courierId === 'steadfast') {
                  return (
                    <div className="flex items-center gap-1.5">
                      <span className="font-black italic text-[#008060] tracking-tight">
                        <span className="text-emerald-600">✓</span> SteadFast
                      </span>
                      <span className="text-[10px] text-gray-400">Courier</span>
                    </div>
                  );
                }
                if (row.courierId === 'redx') {
                  return (
                    <div className="flex items-center gap-1 font-black text-[#e31b23] tracking-wider text-xs">
                      <span>RED</span>
                      <span className="text-black">X</span>
                    </div>
                  );
                }
                if (row.courierId === 'pathao') {
                  return (
                    <div className="flex items-center gap-1">
                      <span className="font-black text-[#e31b23] italic">pathao</span>
                      <span className="text-[10px] text-gray-500 font-bold">courier</span>
                    </div>
                  );
                }
                return (
                  <div className="flex items-center gap-1 font-bold text-amber-600">
                    <span>{row.courierName || 'CarryBee'}</span>
                  </div>
                );
              };

              return (
                <tr key={row.courierId} className="hover:bg-gray-50/50 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      {renderCourierBrand()}
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                          row.apiConfigured
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-gray-100 text-gray-500 border border-gray-200'
                        }`}
                      >
                        {row.apiConfigured ? 'API Ready' : 'Store Orders'}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center text-gray-800 font-mono">{row.totalParcels}</td>
                  <td className="py-3 px-3 text-center text-gray-800 font-mono">{row.delivered}</td>
                  <td className="py-3 px-3 text-center text-gray-800 font-mono">{row.cancelled}</td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-gray-900">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] ${
                        row.totalParcels === 0
                          ? 'text-gray-400'
                          : row.ratio >= 80
                          ? 'bg-emerald-50 text-emerald-700'
                          : row.ratio > 0
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {row.totalParcels === 0 ? '—' : `${row.ratio}%`}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Risk Assessment Insight Banner */}
      <div
        className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
          result.status === 'SAFE'
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
            : result.status === 'MODERATE'
            ? 'bg-amber-50/80 border-amber-200 text-amber-900'
            : result.status === 'NO_DATA'
            ? 'bg-slate-50 border-slate-200 text-slate-800'
            : 'bg-rose-50 border-rose-200 text-rose-900'
        }`}
      >
        {result.status === 'SAFE' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        ) : result.status === 'MODERATE' ? (
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        ) : result.status === 'NO_DATA' ? (
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        ) : (
          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        )}
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <span className="font-bold">
              {result.status === 'SAFE'
                ? 'নিরাপদ ক্রেতা (Low Risk / Safe for COD)'
                : result.status === 'MODERATE'
                ? 'সতর্কবার্তা (Moderate Risk - Verify via Call)'
                : result.status === 'NO_DATA'
                ? 'নতুন ক্রেতা / কোনো পূর্ববর্তী অর্ডার নেই'
                : 'উচ্চ ঝুঁকিপূর্ণ ক্রেতা (High Return/Cancel Risk)'}
            </span>
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/70">
              {result.status}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">
            {result.note || 'Aggregated directly from verified store order records.'}
          </p>
        </div>
      </div>

      {/* Integration Status Footer */}
      <div className="pt-1 flex flex-wrap items-center justify-between text-[11px] text-gray-500 gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`w-2 h-2 rounded-full ${configuredCount > 0 ? 'bg-emerald-500' : 'bg-amber-400'}`}
          />
          <span>
            Connected to <strong>{configuredCount}</strong> of {configs.length} Courier APIs (SteadFast, Pathao, RedX, CarryBee)
          </span>
        </div>
        {onNavigateToConfig && (
          <button
            type="button"
            onClick={() => onNavigateToConfig('steadfast')}
            className="text-[#4f46e5] hover:underline font-semibold flex items-center gap-1"
          >
            <Sliders className="w-3 h-3" />
            <span>Configure Courier APIs & Webhooks</span>
          </button>
        )}
      </div>
    </div>
  );
};
