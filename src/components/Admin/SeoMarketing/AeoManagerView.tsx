import React, { useEffect, useState } from 'react';
import {
  Bot,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Code2,
  HelpCircle,
  Building2,
  Info
} from 'lucide-react';
import type {
  AeoEntityConfig,
  AeoFaqItem,
  AeoPageRecord,
  SeoMarketingBootstrapPayload
} from '../../../types/seoMarketing';
import { ScoreBadge } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

interface AeoManagerViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const AeoManagerView: React.FC<AeoManagerViewProps> = ({
  bootstrap,
  onBootstrapUpdated,
  showToast
}) => {
  const [subTab, setSubTab] = useState<'pages' | 'entity' | 'audit'>('pages');
  const [entityDraft, setEntityDraft] = useState<AeoEntityConfig>(bootstrap.aeoEntity);
  const [sameAsText, setSameAsText] = useState((bootstrap.aeoEntity.sameAsUrls || []).join('\n'));
  const [isSavingEntity, setIsSavingEntity] = useState(false);

  const [selectedPageKey, setSelectedPageKey] = useState<string>(
    bootstrap.pagesMetadata[0]?.pageKey || 'static:home'
  );
  const [pageDraft, setPageDraft] = useState<AeoPageRecord | null>(null);
  const [newQuestionInput, setNewQuestionInput] = useState('');
  const [isSavingPage, setIsSavingPage] = useState(false);
  const [showSchemaPreview, setShowSchemaPreview] = useState(false);

  useEffect(() => {
    setEntityDraft(bootstrap.aeoEntity);
    setSameAsText((bootstrap.aeoEntity.sameAsUrls || []).join('\n'));
  }, [bootstrap.aeoEntity]);

  useEffect(() => {
    const meta = bootstrap.pagesMetadata.find((p) => p.pageKey === selectedPageKey);
    const existingAeo = bootstrap.aeoPages.find((a) => a.pageKey === selectedPageKey);
    if (existingAeo) {
      setPageDraft({
        ...existingAeo,
        faqs: existingAeo.faqs.map((f) => ({ ...f })),
        targetQuestions: [...existingAeo.targetQuestions]
      });
    } else if (meta) {
      setPageDraft({
        pageKey: meta.pageKey,
        pageType: meta.pageType,
        entityName: meta.entityName,
        path: meta.path,
        directAnswerSummary: '',
        targetQuestions: [
          `What is the price of ${meta.entityName} in Bangladesh?`,
          `Does BanglaXpress deliver ${meta.entityName} with Cash on Delivery?`
        ],
        faqs: [],
        schemaTypes:
          meta.pageType === 'product'
            ? ['Product', 'BreadcrumbList', 'FAQPage']
            : meta.pageType === 'blog'
            ? ['Article', 'BreadcrumbList', 'FAQPage']
            : ['Organization', 'BreadcrumbList', 'FAQPage'],
        updatedAt: new Date().toISOString()
      });
    }
  }, [selectedPageKey, bootstrap.aeoPages, bootstrap.pagesMetadata]);

  const handleSaveEntity = async () => {
    setIsSavingEntity(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/aeo/entity', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...entityDraft,
          sameAsUrls: sameAsText
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to save AEO entity');
      onBootstrapUpdated(json.data);
      showToast('AEO Organization, Author & JSON-LD Schema entity configuration saved!');
    } catch (err: any) {
      showToast(err?.message || 'Could not save entity config.');
    } finally {
      setIsSavingEntity(false);
    }
  };

  const handleSavePageAeo = async () => {
    if (!pageDraft) return;
    setIsSavingPage(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/aeo/page', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pageDraft)
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to save AEO page');
      onBootstrapUpdated(json.data);
      showToast(`Saved AEO structured answers & FAQPage schema for "${pageDraft.entityName}"!`);
    } catch (err: any) {
      showToast(err?.message || 'Could not save AEO page.');
    } finally {
      setIsSavingPage(false);
    }
  };

  const handleAddFaq = () => {
    if (!pageDraft) return;
    const nextFaq: AeoFaqItem = {
      id: `faq-${Date.now()}`,
      question: newQuestionInput.trim() || `What should buyers know about ${pageDraft.entityName}?`,
      answer: '',
      intent: 'informational',
      approved: true
    };
    setPageDraft({ ...pageDraft, faqs: [...pageDraft.faqs, nextFaq] });
    setNewQuestionInput('');
  };

  const builtFaqJsonLd = pageDraft
    ? JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: pageDraft.faqs
            .filter((f) => f.question.trim() && f.answer.trim())
            .map((f) => ({
              '@type': 'Question',
              name: f.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: f.answer
              }
            }))
        },
        null,
        2
      )
    : '{}';

  const audit = bootstrap.aeoAudit;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-[#006B3C]" />
            <span>AEO — Answer Engine Optimization Manager</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Structure clear factual answers, FAQPage JSON-LD, and Business/Product entities for
            Google AI Overviews, ChatGPT Search, Perplexity & Bing Copilot.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-white border border-gray-200 p-1 rounded-lg shadow-xs">
          {(
            [
              { id: 'pages', label: 'Page FAQs & Answers' },
              { id: 'entity', label: 'Entity & Schema Markup' },
              { id: 'audit', label: `AEO Audit (${audit.overallAeoScore}/100)` }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                subTab === t.id
                  ? 'bg-[#006B3C] text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Transparency Banner (Honest AEO Note) */}
      <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <p>
          <strong>AEO Transparency Note:</strong> Structured JSON-LD schema, concise direct answers,
          and verified FAQ content improve machine readability for AI answer engines. No tool can
          guarantee inclusion or ranking in third-party AI Overviews or LLM responses.
        </p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500 font-medium">AEO Readiness Score</p>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-1">
            {audit.overallAeoScore}
            <span className="text-xs text-gray-400 font-normal"> / 100</span>
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500 font-medium">Pages with Structured FAQs</p>
          <p className="text-2xl font-bold font-mono text-emerald-700 mt-1">
            {audit.pagesWithFaqs}
            <span className="text-xs text-gray-400 font-normal">
              {' '}
              / {audit.pages.length}
            </span>
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500 font-medium">Pages with Valid Entity Schema</p>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-1">
            {audit.pagesWithValidSchema}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500 font-medium">Missing Direct Answers</p>
          <p className="text-2xl font-bold font-mono text-amber-600 mt-1">
            {audit.weakDirectAnswersCount}
          </p>
        </div>
      </div>

      {/* SUBTAB 1: Page FAQs & Direct Answers */}
      {subTab === 'pages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden max-h-[680px] flex flex-col">
            <div className="px-3.5 py-2.5 bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-700">
              Select Page for AEO Optimization
            </div>
            <div className="divide-y divide-gray-100 overflow-y-auto flex-1">
              {audit.pages.map((p) => (
                <button
                  key={p.pageKey}
                  type="button"
                  onClick={() => setSelectedPageKey(p.pageKey)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                    selectedPageKey === p.pageKey
                      ? 'bg-emerald-50 border-l-4 border-l-[#006B3C]'
                      : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900 truncate">{p.entityName}</p>
                    <p className="text-[11px] text-gray-500 font-mono truncate">
                      {p.faqCount} FAQs · {p.path}
                    </p>
                  </div>
                  <ScoreBadge score={p.aeoScore} />
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-4">
            {pageDraft && (
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-gray-900">{pageDraft.entityName}</h2>
                    <p className="text-[11px] font-mono text-gray-500">{pageDraft.path}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSchemaPreview((p) => !p)}
                      className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{showSchemaPreview ? 'Hide JSON-LD' : 'Preview JSON-LD'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSavePageAeo}
                      disabled={isSavingPage}
                      className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingPage ? 'Saving...' : 'Save AEO & Schema'}</span>
                    </button>
                  </div>
                </div>

                {/* Direct Answer Summary */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Direct Answer Summary (50–250 chars — factual 1–2 sentence definition for AI
                    extraction)
                  </label>
                  <textarea
                    rows={3}
                    value={pageDraft.directAnswerSummary}
                    onChange={(e) =>
                      setPageDraft({ ...pageDraft, directAnswerSummary: e.target.value })
                    }
                    placeholder="Write a clear, factual summary answering what this product/page offers, its price in BDT, and Bangladesh delivery terms..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>

                {/* Question-Based Keyword Research Ideas */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                  <p className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 text-[#006B3C]" />
                    <span>Target Buyer Questions (Click to convert into FAQ)</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      `What is the price of ${pageDraft.entityName} in Bangladesh?`,
                      `Does ${pageDraft.entityName} come with Cash on Delivery in Dhaka & nationwide?`,
                      `Is ${pageDraft.entityName} authentic with warranty from BanglaXpress?`,
                      `How many days does delivery take for ${pageDraft.entityName}?`
                    ].map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setPageDraft({
                            ...pageDraft,
                            faqs: [
                              ...pageDraft.faqs,
                              {
                                id: `faq-${Date.now()}-${idx}`,
                                question: q,
                                answer: '',
                                intent: idx === 0 ? 'transactional' : 'informational',
                                approved: true
                              }
                            ]
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-white border border-gray-300 hover:border-[#006B3C] text-[11px] text-gray-700 hover:text-[#006B3C] cursor-pointer"
                      >
                        + {q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* FAQ List Editor */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-gray-800">
                      Structured FAQs ({pageDraft.faqs.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newQuestionInput}
                        onChange={(e) => setNewQuestionInput(e.target.value)}
                        placeholder="Add custom question..."
                        className="px-2.5 py-1 border border-gray-300 rounded-lg text-xs w-56"
                      />
                      <button
                        type="button"
                        onClick={handleAddFaq}
                        className="px-3 py-1 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add FAQ</span>
                      </button>
                    </div>
                  </div>

                  {pageDraft.faqs.length === 0 ? (
                    <div className="p-5 rounded-xl border border-dashed border-gray-300 text-center text-xs text-gray-500">
                      No FAQs configured for this page yet. Click any suggested question above or
                      click "Add FAQ" to generate live FAQPage JSON-LD schema.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {pageDraft.faqs.map((faq, idx) => (
                        <div
                          key={faq.id}
                          className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/70 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase text-gray-500">
                              FAQ #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setPageDraft({
                                  ...pageDraft,
                                  faqs: pageDraft.faqs.filter((f) => f.id !== faq.id)
                                })
                              }
                              className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                              title="Remove FAQ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={faq.question}
                            onChange={(e) => {
                              const next = [...pageDraft.faqs];
                              next[idx] = { ...next[idx], question: e.target.value };
                              setPageDraft({ ...pageDraft, faqs: next });
                            }}
                            placeholder="Question"
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-semibold bg-white"
                          />
                          <textarea
                            rows={2}
                            value={faq.answer}
                            onChange={(e) => {
                              const next = [...pageDraft.faqs];
                              next[idx] = { ...next[idx], answer: e.target.value };
                              setPageDraft({ ...pageDraft, faqs: next });
                            }}
                            placeholder="Write a concise, factual answer..."
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {showSchemaPreview && (
                  <div className="bg-slate-900 text-emerald-300 rounded-xl p-4 text-[11px] font-mono overflow-x-auto">
                    <p className="text-slate-400 mb-2">// Live FAQPage JSON-LD Schema Preview</p>
                    <pre>{builtFaqJsonLd}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: Organization, Author & JSON-LD Schema Entity Settings */}
      {subTab === 'entity' && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#006B3C]" />
              <h2 className="text-sm font-bold text-gray-900">
                Organization, Author & Global Schema.org Entity Markup
              </h2>
            </div>
            <button
              type="button"
              onClick={handleSaveEntity}
              disabled={isSavingEntity}
              className="px-4 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingEntity ? 'Saving...' : 'Save Entity Schema'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Organization Name</label>
              <input
                type="text"
                value={entityDraft.organizationName}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, organizationName: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Canonical Organization URL</label>
              <input
                type="text"
                value={entityDraft.organizationUrl}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, organizationUrl: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Support Phone</label>
              <input
                type="text"
                value={entityDraft.contactPhone}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, contactPhone: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Support Email</label>
              <input
                type="email"
                value={entityDraft.contactEmail}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, contactEmail: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Author / Editorial Entity</label>
              <input
                type="text"
                value={entityDraft.authorName}
                onChange={(e) => setEntityDraft({ ...entityDraft, authorName: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Author Credentials / Trust Note</label>
              <input
                type="text"
                value={entityDraft.authorCredentials}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, authorCredentials: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Verified Business Description (Entity Graph)
              </label>
              <textarea
                rows={2}
                value={entityDraft.businessDescription}
                onChange={(e) =>
                  setEntityDraft({ ...entityDraft, businessDescription: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Official Social Profiles (sameAs URLs — one per line)
              </label>
              <textarea
                rows={2}
                value={sameAsText}
                onChange={(e) => setSameAsText(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Schema Type Toggles */}
          <div className="border-t border-gray-100 pt-4">
            <p className="text-xs font-bold text-gray-700 mb-2.5">
              Active Storefront Schema.org JSON-LD Types
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {(
                [
                  { key: 'enableOrganizationSchema', label: 'Organization' },
                  { key: 'enableProductSchema', label: 'Product & Offer' },
                  { key: 'enableBreadcrumbSchema', label: 'BreadcrumbList' },
                  { key: 'enableArticleSchema', label: 'Article / Guide' },
                  { key: 'enableFaqSchema', label: 'FAQPage' }
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer text-xs font-semibold text-gray-800"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(entityDraft[item.key])}
                    onChange={(e) =>
                      setEntityDraft({ ...entityDraft, [item.key]: e.target.checked })
                    }
                    className="rounded accent-[#006B3C]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: Full AEO Audit Table */}
      {subTab === 'audit' && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-gray-200 text-gray-500">
              <tr>
                <th className="py-2 font-semibold">Page</th>
                <th className="py-2 font-semibold">FAQs</th>
                <th className="py-2 font-semibold">Direct Answer</th>
                <th className="py-2 font-semibold">Schema</th>
                <th className="py-2 font-semibold">AEO Score</th>
                <th className="py-2 font-semibold">Priority Finding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {audit.pages.map((p) => (
                <tr key={p.pageKey} className="hover:bg-gray-50">
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPageKey(p.pageKey);
                        setSubTab('pages');
                      }}
                      className="font-semibold text-gray-900 hover:text-[#006B3C] text-left cursor-pointer"
                    >
                      {p.entityName}
                    </button>
                    <p className="text-[11px] font-mono text-gray-400">{p.path}</p>
                  </td>
                  <td className="py-2.5 font-mono">{p.faqCount}</td>
                  <td className="py-2.5">
                    {p.hasDirectAnswer ? (
                      <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Missing
                      </span>
                    )}
                  </td>
                  <td className="py-2.5">
                    {p.hasEntitySchema ? (
                      <span className="text-emerald-700 font-semibold">Active</span>
                    ) : (
                      <span className="text-rose-600 font-semibold">Missing</span>
                    )}
                  </td>
                  <td className="py-2.5">
                    <ScoreBadge score={p.aeoScore} />
                  </td>
                  <td className="py-2.5 text-gray-600 max-w-xs truncate">
                    {p.issues[0] || 'Well-structured for answer engines'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
