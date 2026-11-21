import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  HelpCircle,
  History,
  Lock,
  Plus,
  Search,
  Shield,
  Trash2
} from 'lucide-react';
import type {
  CmsActivityLog,
  CmsAdminBootstrapPayload,
  CmsContactSubmission,
  CmsEmailTransportStatus,
  CmsFaqItem,
  CmsPageRecord,
  CmsPageSeoAnalysis,
  CmsRoleCapabilities,
  CmsRoleId,
  CmsSettings,
  CmsSupportSettings
} from '../../../types/cms';
import { cmsApiFetch, formatCmsDate, notifyCmsStorefrontUpdated } from './CmsShared';
import { CustomerMessagesPanel } from '../views/CustomerMessagesView';

/* ============================================================================
 * 1. SEO & SOCIAL SHARING MANAGER (with Google SERP & Social OG Previews)
 * ========================================================================== */
interface CmsSeoSocialManagerProps {
  pages: CmsPageRecord[];
  seoAnalyses: Record<string, CmsPageSeoAnalysis>;
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const CmsSeoSocialManager: React.FC<CmsSeoSocialManagerProps> = ({
  pages,
  seoAnalyses,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [selectedId, setSelectedId] = useState<string>(pages[0]?.id || '');
  const selectedPage = pages.find((p) => p.id === selectedId) || pages[0];
  const [seoForm, setSeoForm] = useState(selectedPage?.seo || null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (selectedPage) setSeoForm({ ...selectedPage.seo });
  }, [selectedId, selectedPage?.updatedAt]);

  if (!selectedPage || !seoForm) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
        No pages available for SEO analysis yet.
      </div>
    );
  }

  const analysis = seoAnalyses[selectedPage.id] || { pageId: selectedPage.id, score: 100, issues: [] };

  const handleSaveSeo = async () => {
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/pages/${selectedPage.id}`,
        role,
        {
          method: 'PUT',
          body: JSON.stringify({
            seo: seoForm,
            revisionNote: 'Updated SEO & Social Sharing metadata'
          })
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save SEO metadata.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Saved SEO & Social Sharing settings for "${selectedPage.titleEn}".`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left: Page List + Score */}
      <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
            Select CMS Page ({pages.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
          {pages.map((p) => {
            const a = seoAnalyses[p.id];
            const score = a?.score ?? 100;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedId(p.id)}
                className={`w-full text-left p-3.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selectedPage.id === p.id ? 'bg-rose-50/70 border-l-4 border-rose-600' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{p.titleEn}</p>
                  <p className="text-[11px] font-mono text-emerald-700 truncate">{p.slug}</p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                    score >= 85
                      ? 'bg-emerald-50 text-emerald-700'
                      : score >= 65
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {score}/100
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: SEO Editor + SERP/OG Previews + Diagnostics */}
      <div className="xl:col-span-8 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{selectedPage.titleEn} — SEO & Social Sharing</h3>
              <p className="text-[11px] text-slate-500">
                Canonical URL, bilingual meta tags, Open Graph social preview, and search crawl rules.
              </p>
            </div>
            <button
              type="button"
              disabled={!capabilities.canEditPages || saving}
              onClick={handleSaveSeo}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save SEO Metadata'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                SEO Title (English) — {seoForm.seoTitleEn.length}/65 chars
              </label>
              <input
                type="text"
                value={seoForm.seoTitleEn}
                onChange={(e) => setSeoForm({ ...seoForm, seoTitleEn: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                SEO Title (বাংলা)
              </label>
              <input
                type="text"
                value={seoForm.seoTitleBn}
                onChange={(e) => setSeoForm({ ...seoForm, seoTitleBn: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Meta Description (English) — {seoForm.metaDescriptionEn.length}/160 chars
              </label>
              <textarea
                rows={2}
                value={seoForm.metaDescriptionEn}
                onChange={(e) => setSeoForm({ ...editingSeoSafe(seoForm), metaDescriptionEn: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Meta Description (বাংলা)
              </label>
              <textarea
                rows={2}
                value={seoForm.metaDescriptionBn}
                onChange={(e) => setSeoForm({ ...seoForm, metaDescriptionBn: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Focus Keyword</label>
              <input
                type="text"
                value={seoForm.focusKeyword}
                onChange={(e) => setSeoForm({ ...seoForm, focusKeyword: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Canonical URL</label>
              <input
                type="text"
                value={seoForm.canonicalUrl}
                onChange={(e) => setSeoForm({ ...seoForm, canonicalUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Robots Index / Follow</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={seoForm.robotsIndex}
                  onChange={(e) =>
                    setSeoForm({ ...seoForm, robotsIndex: e.target.value as 'index' | 'noindex' })
                  }
                  className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  <option value="index">index</option>
                  <option value="noindex">noindex</option>
                </select>
                <select
                  value={seoForm.robotsFollow}
                  onChange={(e) =>
                    setSeoForm({ ...seoForm, robotsFollow: e.target.value as 'follow' | 'nofollow' })
                  }
                  className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  <option value="follow">follow</option>
                  <option value="nofollow">nofollow</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Image Alt Text</label>
              <input
                type="text"
                value={seoForm.imageAltText}
                onChange={(e) => setSeoForm({ ...seoForm, imageAltText: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">OG Social Title</label>
              <input
                type="text"
                value={seoForm.ogTitle}
                onChange={(e) => setSeoForm({ ...seoForm, ogTitle: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">OG Image URL</label>
              <input
                type="text"
                value={seoForm.ogImage}
                onChange={(e) => setSeoForm({ ...seoForm, ogImage: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Google Search SERP & Social Card Preview */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Google Search Snippet Preview
            </p>
            <p className="text-xs text-emerald-700 font-mono truncate">
              {seoForm.canonicalUrl || `https://banglaxpress.store${selectedPage.slug}`}
            </p>
            <p className="text-base font-semibold text-blue-700 leading-snug">
              {seoForm.seoTitleEn || selectedPage.titleEn}
            </p>
            <p className="text-xs text-slate-600 line-clamp-2">
              {seoForm.metaDescriptionEn || selectedPage.descriptionEn || 'No meta description set yet.'}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Facebook / Social Share Card
            </p>
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              {seoForm.ogImage && (
                <img src={seoForm.ogImage} alt={seoForm.imageAltText} className="w-full h-24 object-cover" />
              )}
              <div className="p-2.5">
                <p className="text-[10px] uppercase font-bold text-slate-400">BANGLAXPRESS.STORE</p>
                <p className="text-xs font-bold text-slate-900 truncate">
                  {seoForm.ogTitle || seoForm.seoTitleEn || selectedPage.titleEn}
                </p>
                <p className="text-[11px] text-slate-600 line-clamp-1">
                  {seoForm.ogDescription || seoForm.metaDescriptionEn}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* SEO Analyzer Issues */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
              Real-Time Page SEO Audit (Score: {analysis.score}/100)
            </h4>
          </div>
          {analysis.issues.length === 0 ? (
            <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              No SEO warnings detected on this page!
            </p>
          ) : (
            <div className="space-y-2">
              {analysis.issues.map((iss, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-xs ${
                    iss.severity === 'critical'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {iss.message}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-90">{iss.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function editingSeoSafe<T>(obj: T): T {
  return obj;
}

/* ============================================================================
 * 2. CUSTOMER SUPPORT, FAQs & CONTACT SUBMISSIONS INBOX
 * ========================================================================== */
interface CmsSupportPanelProps {
  support: CmsSupportSettings;
  submissions: CmsContactSubmission[];
  emailTransportStatus?: CmsEmailTransportStatus | null;
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const CmsSupportPanel: React.FC<CmsSupportPanelProps> = ({
  support,
  submissions,
  emailTransportStatus,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [form, setForm] = useState<CmsSupportSettings>(support);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(support);
  }, [support]);

  const handleSaveSupport = async () => {
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/support',
        role,
        {
          method: 'PUT',
          body: JSON.stringify(form)
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save support settings.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast('Customer Support & FAQs updated live on storefront.');
    } finally {
      setSaving(false);
    }
  };

  const addFaq = () => {
    const nextFaq: CmsFaqItem = {
      id: `faq-${Date.now()}`,
      questionEn: 'New FAQ Question',
      questionBn: 'নতুন প্রশ্ন',
      answerEn: 'Write clear answer here...',
      answerBn: 'এখানে উত্তর লিখুন...',
      category: 'General',
      active: true,
      sortOrder: form.faqs.length + 1
    };
    setForm({ ...form, faqs: [...form.faqs, nextFaq] });
  };

  return (
    <div className="space-y-5">
      {/* Support Contact Details */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Customer Support Details & FAQs
            </h3>
            <p className="text-[11px] text-slate-500">
              Powers Footer contacts, Top Announcement hotline, `/contact-us`, and `/faq` pages.
            </p>
          </div>
          <button
            type="button"
            disabled={!capabilities.canManageSupportAndSettings || saving}
            onClick={handleSaveSupport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Support & FAQs'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Hotline Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">WhatsApp Number</label>
            <input
              type="text"
              value={form.whatsapp}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Support Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Address (EN)</label>
            <input
              type="text"
              value={form.addressEn}
              onChange={(e) => setForm({ ...form, addressEn: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Business Hours (EN)</label>
            <input
              type="text"
              value={form.businessHoursEn}
              onChange={(e) => setForm({ ...form, businessHoursEn: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Facebook Page URL</label>
            <input
              type="text"
              value={form.facebookUrl}
              onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
        </div>

        {/* FAQs Editor */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-rose-600" />
              Interactive FAQ Items ({form.faqs.length})
            </h4>
            <button
              type="button"
              onClick={addFaq}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add FAQ
            </button>
          </div>
          <div className="space-y-2.5">
            {form.faqs.map((faq, idx) => (
              <div key={faq.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600">FAQ #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, faqs: form.faqs.filter((f) => f.id !== faq.id) })
                    }
                    className="text-rose-600 hover:text-rose-700 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={faq.questionEn}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        faqs: form.faqs.map((f) =>
                          f.id === faq.id ? { ...f, questionEn: e.target.value } : f
                        )
                      })
                    }
                    placeholder="Question (English)"
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                  <input
                    type="text"
                    value={faq.questionBn}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        faqs: form.faqs.map((f) =>
                          f.id === faq.id ? { ...f, questionBn: e.target.value } : f
                        )
                      })
                    }
                    placeholder="প্রশ্ন (বাংলা)"
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                  <textarea
                    rows={2}
                    value={faq.answerEn}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        faqs: form.faqs.map((f) =>
                          f.id === faq.id ? { ...f, answerEn: e.target.value } : f
                        )
                      })
                    }
                    placeholder="Answer (English)"
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                  <textarea
                    rows={2}
                    value={faq.answerBn}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        faqs: form.faqs.map((f) =>
                          f.id === faq.id ? { ...f, answerBn: e.target.value } : f
                        )
                      })
                    }
                    placeholder="উত্তর (বাংলা)"
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Contact Submissions Inbox (Full Delivery Status, Filters, Retry & Reply) */}
      <CustomerMessagesPanel
        submissions={submissions}
        emailTransportStatus={emailTransportStatus}
        role={role}
        onBootstrapUpdate={onBootstrapUpdate}
        showToast={showToast}
      />
    </div>
  );
};

/* ============================================================================
 * 3. CONTENT SETTINGS & RBAC ROLE MATRIX
 * ========================================================================== */
interface CmsSettingsPanelProps {
  settings: CmsSettings;
  roles: CmsRoleCapabilities[];
  activeRole: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const CmsSettingsPanel: React.FC<CmsSettingsPanelProps> = ({
  settings,
  roles,
  activeRole,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [form, setForm] = useState<CmsSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/settings',
        activeRole,
        {
          method: 'PUT',
          body: JSON.stringify(form)
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save Content Settings.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast('CMS settings saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-rose-600" />
              Bilingual Language, Publishing & Security Settings
            </h3>
            <p className="text-[11px] text-slate-500">
              Control default/fallback storefront languages, HTML sanitization, automatic 301 redirects, and scheduler.
            </p>
          </div>
          <button
            type="button"
            disabled={!capabilities.canManageSupportAndSettings || saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            Save Settings
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Default Storefront Language
            </label>
            <select
              value={form.defaultLanguage}
              onChange={(e) =>
                setForm({ ...form, defaultLanguage: e.target.value as 'en' | 'bn' })
              }
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
            >
              <option value="bn">বাংলা (Bangla)</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Fallback Language (when translation is missing)
            </label>
            <select
              value={form.fallbackLanguage}
              onChange={(e) =>
                setForm({ ...form, fallbackLanguage: e.target.value as 'en' | 'bn' })
              }
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
            >
              <option value="en">English (Recommended)</option>
              <option value="bn">বাংলা (Bangla)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableScheduledPublishing}
              onChange={(e) =>
                setForm({ ...form, enableScheduledPublishing: e.target.checked })
              }
            />
            Enable automatic scheduled page publishing & expired banner cleanup
          </label>
          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.sanitizeHtmlStrict}
              onChange={(e) => setForm({ ...form, sanitizeHtmlStrict: e.target.checked })}
            />
            Strictly sanitize HTML & SVG uploads (removes unsafe scripts & event handlers)
          </label>
          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.autoCreate301OnSlugChange}
              onChange={(e) =>
                setForm({ ...form, autoCreate301OnSlugChange: e.target.checked })
              }
            />
            Automatically create 301 SEO redirects when changing a published page slug
          </label>
        </div>
      </div>

      {/* RBAC Permissions Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-rose-600" />
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
            CMS Role-Based Access Control (RBAC) Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-3">Edit Pages</th>
                <th className="py-2.5 px-3">Publish</th>
                <th className="py-2.5 px-3">Delete Pages</th>
                <th className="py-2.5 px-3">Nav & Footer</th>
                <th className="py-2.5 px-3">Media</th>
                <th className="py-2.5 px-3">Banners / Promos</th>
                <th className="py-2.5 px-3">Settings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roles.map((r) => (
                <tr
                  key={r.role}
                  className={r.role === activeRole ? 'bg-rose-50/50 font-semibold' : ''}
                >
                  <td className="py-2.5 px-4">
                    <span className="font-bold text-slate-900">{r.label}</span>
                    <p className="text-[10px] text-slate-500">{r.description}</p>
                  </td>
                  {[
                    r.canEditPages,
                    r.canPublishPages,
                    r.canDeletePages,
                    r.canManageNavigation,
                    r.canManageMedia,
                    r.canManageBanners && r.canManagePromotions,
                    r.canManageSupportAndSettings
                  ].map((allowed, idx) => (
                    <td key={idx} className="py-2.5 px-3">
                      {allowed ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                          Allowed
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-400">
                          Restricted
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. CMS ACTIVITY HISTORY TIMELINE
 * ========================================================================== */
export const CmsActivityHistoryPanel: React.FC<{ logs: CmsActivityLog[] }> = ({ logs }) => {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');

  const filtered = logs.filter((log) => {
    if (moduleFilter !== 'all' && log.module !== moduleFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.actor.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search activity by actor, action, or details..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold"
        >
          <option value="all">All Modules ({logs.length})</option>
          <option value="pages">Pages</option>
          <option value="media">Media Library</option>
          <option value="banners">Hero Banners</option>
          <option value="navigation">Navigation & Footer</option>
          <option value="promotions">Promotions</option>
          <option value="support">Support & Inbox</option>
          <option value="settings">Settings</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No CMS activity entries match your search.
          </div>
        ) : (
          filtered.map((entry) => (
            <div key={entry.id} className="p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{entry.action}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 uppercase">
                      {entry.module}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">{entry.details}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    By <span className="font-semibold text-slate-600">{entry.actor}</span> ({entry.actorRole})
                  </p>
                </div>
              </div>
              <span className="text-[11px] text-slate-400 shrink-0 inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatCmsDate(entry.timestamp)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
