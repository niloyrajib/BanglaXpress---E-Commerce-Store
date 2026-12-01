import React, { useEffect, useState } from 'react';
import { Lock, User, KeyRound, ShieldAlert, ArrowRight, CheckCircle2, X, ShieldCheck } from 'lucide-react';
import { checkAdminAuthStatus, loginAdmin, setupFirstAdmin } from '../../utils/adminAuth';

interface AdminLoginProps {
  onLoginSuccess: (adminName: string) => void;
  onClose: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess, onClose }) => {
  const [adminId, setAdminId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState<boolean>(false);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    checkAdminAuthStatus()
      .then((status) => {
        if (!active) return;
        setRequiresSetup(status.requiresSetup);
      })
      .catch(() => {
        // fallback to standard login view
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanId = adminId.trim();
    if (!cleanId || !password) {
      setErrorMsg('অ্যাডমিন আইডি ও পাসওয়ার্ড প্রদান করুন।');
      return;
    }

    if (requiresSetup) {
      if (password.length < 8) {
        setErrorMsg('নিরাপত্তার জন্য পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না।');
        return;
      }
    }

    setIsLoading(true);
    try {
      const result = requiresSetup
        ? await setupFirstAdmin({ username: cleanId, password, confirmPassword })
        : await loginAdmin({ username: cleanId, password, rememberMe });

      if (!result.ok || !result.admin) {
        setErrorMsg(
          result.error || 'ভুল অ্যাডমিন আইডি অথবা পাসওয়ার্ড! অনুগ্রহ করে সঠিক তথ্য প্রদান করুন।'
        );
        return;
      }

      onLoginSuccess(result.admin.displayName || result.admin.username);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'সার্ভারের সাথে সংযোগ করতে সমস্যা হয়েছে।'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative w-full max-w-md mx-auto bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
      {/* Top Banner Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 px-6 py-7 text-white relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
          title="ওয়েবসাইটে ফিরে যান (Close)"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center text-white shadow-lg shadow-rose-600/30">
            {requiresSetup ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-black tracking-tight">BanglaXpress Admin</h3>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                {requiresSetup ? 'Initial Setup' : 'Back-End'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {requiresSetup
                ? 'প্রথম সুপার অ্যাডমিন অ্যাকাউন্ট সেটআপ করুন'
                : 'অ্যাডমিন ও ই-কমার্স কন্ট্রোল প্যানেল'}
            </p>
          </div>
        </div>

        <p className="text-[11.5px] text-slate-300 leading-relaxed mt-2">
          {requiresSetup
            ? 'সার্ভারে এখনো কোনো অ্যাডমিন পাসওয়ার্ড নির্ধারণ করা হয়নি। আপনার সুপার অ্যাডমিন পাসওয়ার্ড তৈরি করে প্যানেলে প্রবেশ করুন।'
            : 'অর্ডার ট্র্যাকিং, প্রোডাক্ট এডিটর, কুরিয়ার ইন্টিগ্রেশন ও ফ্রড চেক পরিচালনা করতে লগইন করুন।'}
        </p>
      </div>

      {/* Form Content */}
      <div className="p-6 space-y-5">
        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2 animate-in fade-in">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {checkingStatus ? (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
            <span className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
            <span>সেশন ও নিরাপত্তা যাচাই করা হচ্ছে...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                অ্যাডমিন আইডি (Admin ID) *
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={adminId}
                  onChange={(e) => setAdminId(e.target.value)}
                  placeholder="Enter Admin ID"
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-rose-600 transition-all text-slate-900 font-medium"
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {requiresSetup ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *' : 'পাসওয়ার্ড (Password) *'}
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  autoComplete={requiresSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder=""
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-rose-600 transition-all text-slate-900 font-medium"
                />
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {requiresSetup && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  পাসওয়ার্ড নিশ্চিত করুন (Confirm Password) *
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder=""
                    className="w-full pl-9 pr-3 py-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl outline-none focus:bg-white focus:border-rose-600 transition-all text-slate-900 font-medium"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            )}

            {!requiresSetup && (
              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 text-rose-600 rounded border-slate-300 focus:ring-rose-500"
                  />
                  <span>লগইন মনে রাখুন (Remember Session)</span>
                </label>
                <span className="text-[11px] text-slate-400 font-mono">Role: SuperAdmin</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer"
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{requiresSetup ? 'সেটআপ সম্পন্ন হচ্ছে...' : 'যাচাই করা হচ্ছে...'}</span>
                </span>
              ) : (
                <>
                  <span>
                    {requiresSetup ? 'অ্যাডমিন সেটআপ সম্পন্ন করুন' : 'প্যানেলে প্রবেশ করুন'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1 text-emerald-600 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Server-Verified Session Auth</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-900 font-medium transition-colors"
          >
            ওয়েবসাইটে ফিরে যান →
          </button>
        </div>
      </div>
    </div>
  );
};
