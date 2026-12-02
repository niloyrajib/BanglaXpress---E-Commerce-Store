import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Save,
  Search,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Check,
  X,
  Link2,
  Image as ImageIcon,
  Globe
} from 'lucide-react';
import type {
  AiSeoWriterResult,
  SeoMarketingBootstrapPayload,
  SeoPageMetadataRecord,
  SeoPageType
} from '../../../types/seoMarketing';
import { ScoreBadge, safeParseJsonResponse } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

interface SeoManagerViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  initialSelectedPageKey?: string | null;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const PAGE_TYPE_FILTERS: Array<{ id: 'all' | SeoPageType; label: string }> = [
  { id: 'all', label: 'All Pages' },
  { id: 'product', label: 'Products' },
  { id: 'category', label: 'Categories' },
  { id: 'collection', label: 'Collections' },
  { id: 'brand', label: 'Brands' },
  { id: 'blog', label: 'Blog Posts' },
  { id: 'landing', label: 'Landing Pages' },
  { id: 'static', label: 'Static Pages' }
];

export const SeoManagerView: React.FC<SeoManagerViewProps> = ({
  bootstrap,
  initialSelectedPageKey,
  onBootstrapUpdated,
  showToast
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | SeoPageType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string>(
    initialSelectedPageKey || bootstrap.pagesMetadata[0]?.pageKey || ''
  );

  const [draft, setDraft] = useState<SeoPageMetadataRecord | null>(null);
  const [secondaryKwInput, setSecondaryKwInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // AI SEO Writer state (Edit, Preview & Approve before publishing)
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiDraft, setAiDraft] = useState<AiSeoWriterResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Add New Page modal state
  const [showCreatePage, setShowCreatePage] = useState(false);
  const [newPageType, setNewPageType] = useState<'blog' | 'landing' | 'static'>('landing');
  const [newPageName, setNewPageName] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');

  useEffect(() => {
    if (initialSelectedPageKey) {
      setSelectedKey(initialSelectedPageKey);
    }
  }, [initialSelectedPageKey]);

  const auditMap = useMemo(() => {
    const m = new Map(bootstrap.seoAudit.pages.map((p) => [p.pageKey, p]));
    return m;
  }, [bootstrap.seoAudit.pages]);

  const filteredPages = useMemo(() => {
    return bootstrap.pagesMetadata.filter((p) => {
      if (typeFilter !== 'all' && p.pageType !== typeFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        p.entityName.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q) ||
        p.focusKeyword.toLowerCase().includes(q)
      );
    });
  }, [bootstrap.pagesMetadata, typeFilter, searchQuery]);

  useEffect(() => {
    const found =
      bootstrap.pagesMetadata.find((p) => p.pageKey === selectedKey) || filteredPages[0] || null;
    if (found) {
      setDraft({ ...found, imageAlts: found.imageAlts ? [...found.imageAlts] : [] });
      setSecondaryKwInput((found.secondaryKeywords || []).join(', '));
      setAiDraft(null);
      setAiError(null);
    }
  }, [selectedKey, bootstrap.pagesMetadata]);

  const currentAudit = draft ? auditMap.get(draft.pageKey) : undefined;

  const handleSaveMetadata = async () => {
    if (!draft) return;
    setIsSaving(true);
    try {
      const payload: SeoPageMetadataRecord = {
        ...draft,
        secondaryKeywords: secondaryKwInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      };
      const res = await adminFetch('/api/admin/seo-marketing/metadata', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to save SEO metadata.');
      }
      onBootstrapUpdated(json.data);
      showToast(`SEO metadata saved & live audit updated for "${draft.entityName}"`);
    } catch (err: any) {
      showToast(err?.message || 'Could not save SEO metadata.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerateAiSeo = async () => {
    if (!draft) return;
    setIsGeneratingAi(true);
    setAiError(null);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/ai/seo-writer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageKey: draft.pageKey,
          pageType: draft.pageType,
          entityName: draft.entityName,
          currentTitle: draft.seoTitle,
          currentDescription: draft.metaDescription,
          currentBody: draft.bodyContent || '',
          focusKeyword: draft.focusKeyword,
          images: (draft.imageAlts || []).map((i) => i.url)
        })
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'AI SEO Writer failed.');
      }
      setAiDraft(json.result);
    } catch (err: any) {
      setAiError(err?.message || 'AI SEO Writer unavailable.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleApproveAiDraftIntoEditor = () => {
    if (!draft || !aiDraft) return;
    const nextAlts = (draft.imageAlts || []).map((img, idx) => {
      const suggested = aiDraft.imageAltSuggestions?.find((s) => s.index === idx);
      return suggested ? { ...img, alt: suggested.altText } : img;
    });
    setDraft({
      ...draft,
      seoTitle: aiDraft.seoTitle,
      metaDescription: aiDraft.metaDescription,
      focusKeyword: aiDraft.focusKeyword,
      ogTitle: aiDraft.seoTitle,
      ogDescription: aiDraft.metaDescription,
      bodyContent: aiDraft.improvedProductDescription || draft.bodyContent,
      imageAlts: nextAlts
    });
    setSecondaryKwInput((aiDraft.secondaryKeywords || []).join(', '));
    showToast('AI draft loaded into editor. Review and click "Save & Publish SEO" to commit.');
    setAiDraft(null);
  };

  const handleCreatePage = async () => {
    if (!newPageName.trim()) return;
    try {
      const res = await adminFetch('/api/admin/seo-marketing/pages/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageType: newPageType,
          entityName: newPageName.trim(),
          slug: newPageSlug.trim()
        })
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to create page');
      onBootstrapUpdated(json.data);
      setSelectedKey(json.record.pageKey);
      setNewPageName('');
      setNewPageSlug('');
      setShowCreatePage(false);
      showToast(`Created ${newPageType} page "${json.record.entityName}" in SEO Manager.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to create page.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Advanced SEO Manager & AI Writer</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Optimize metadata, Open Graph cards, canonical URLs, robots indexing, alt text & AI copy
            for every store page.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreatePage((prev) => !prev)}
          className="px-3.5 py-2 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Blog / Landing / Static Page</span>
        </button>
      </div>

      {showCreatePage && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Page Type</label>
            <select
              value={newPageType}
              onChange={(e) => setNewPageType(e.target.value as 'blog' | 'landing' | 'static')}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white"
            >
              <option value="landing">Landing Page</option>
              <option value="blog">Blog Post</option>
              <option value="static">Static Page</option>
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Page Title / Name</label>
            <input
              type="text"
              value={newPageName}
              onChange={(e) => setNewPageName(e.target.value)}
              placeholder="e.g., Eid Gadget Offers 2026"
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
            />
          </div>
          <div className="min-w-[180px]">
            <label className="block text-[11px] font-bold text-gray-600 mb-1">Custom Slug (Optional)</label>
            <input
              type="text"
              value={newPageSlug}
              onChange={(e) => setNewPageSlug(e.target.value)}
              placeholder="eid-gadget-offers"
              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-mono"
            />
          </div>
          <button
            type="button"
            onClick={handleCreatePage}
            className="px-4 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer"
          >
            Create Page
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {PAGE_TYPE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                typeFilter === f.id
                  ? 'bg-[#006B3C] text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search page, URL, keyword..."
            className="w-full pl-8 pr-3 py-1.5 border border-gray-300 rounded-lg text-xs"
          />
        </div>
      </div>

      {/* Main Split: Left Page Directory | Right SEO Editor + Live Analysis + AI Writer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden flex flex-col max-h-[780px]">
          <div className="px-3.5 py-2.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between text-xs font-bold text-gray-700">
            <span>Pages ({filteredPages.length})</span>
            <span className="text-[11px] font-normal text-gray-500">Click to edit</span>
          </div>
          <div className="divide-y divide-gray-100 overflow-y-auto flex-1">
            {filteredPages.map((p) => {
              const a = auditMap.get(p.pageKey);
              const isSelected = draft?.pageKey === p.pageKey;
              return (
                <button
                  key={p.pageKey}
                  type="button"
                  onClick={() => setSelectedKey(p.pageKey)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                    isSelected ? 'bg-emerald-50/70 border-l-4 border-l-[#006B3C]' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9.5px] uppercase font-bold px-1.5 py-0.2 rounded bg-gray-100 text-gray-600">
                        {p.pageType}
                      </span>
                      <span className="text-xs font-semibold text-gray-900 truncate">
                        {p.entityName}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-gray-500 truncate mt-0.5">{p.path}</p>
                  </div>
                  <ScoreBadge score={a?.score ?? null} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Editor */}
        <div className="lg:col-span-8 space-y-4">
          {!draft ? (
            <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-xs text-gray-500">
              Select a page from the left list to edit its SEO metadata and run AI optimization.
            </div>
          ) : (
            <>
              {/* Editor Card */}
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        {draft.pageType}
                      </span>
                      <h2 className="text-sm font-bold text-gray-900">{draft.entityName}</h2>
                    </div>
                    <p className="text-[11px] font-mono text-gray-500 mt-0.5">
                      {draft.canonicalUrl}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateAiSeo}
                      disabled={isGeneratingAi}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isGeneratingAi ? 'Generating AI Draft...' : 'AI SEO Writer'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveMetadata}
                      disabled={isSaving}
                      className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Save & Publish SEO'}</span>
                    </button>
                  </div>
                </div>

                {/* AI SEO Writer Preview & Approval Panel */}
                {aiError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{aiError}</span>
                  </div>
                )}

                {aiDraft && (
                  <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-indigo-700" />
                        <span className="text-xs font-bold text-indigo-950">
                          AI SEO Writer Draft ({aiDraft.modelUsed}) — Review Before Approving
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleApproveAiDraftIntoEditor}
                          className="px-3 py-1 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve into Editor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiDraft(null)}
                          className="p-1 rounded-lg hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-lg border border-indigo-100">
                        <p className="text-[10px] font-bold uppercase text-indigo-600">
                          Proposed SEO Title ({aiDraft.seoTitle.length} chars)
                        </p>
                        <p className="font-semibold text-gray-900 mt-1">{aiDraft.seoTitle}</p>
                      </div>
                      <div className="bg-white p-3 rounded-lg border border-indigo-100">
                        <p className="text-[10px] font-bold uppercase text-indigo-600">
                          Focus & Secondary Keywords
                        </p>
                        <p className="font-semibold text-gray-900 mt-1">{aiDraft.focusKeyword}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {(aiDraft.secondaryKeywords || []).join(', ')}
                        </p>
                      </div>
                      <div className="md:col-span-2 bg-white p-3 rounded-lg border border-indigo-100">
                        <p className="text-[10px] font-bold uppercase text-indigo-600">
                          Proposed Meta Description ({aiDraft.metaDescription.length} chars)
                        </p>
                        <p className="text-gray-800 mt-1">{aiDraft.metaDescription}</p>
                      </div>
                      <div className="md:col-span-2 bg-white p-3 rounded-lg border border-indigo-100">
                        <p className="text-[10px] font-bold uppercase text-indigo-600">
                          Improved Search-Intent Description
                        </p>
                        <p className="text-gray-700 mt-1 whitespace-pre-line">
                          {aiDraft.improvedProductDescription}
                        </p>
                      </div>
                    </div>

                    {aiDraft.internalLinkSuggestions?.length > 0 && (
                      <div className="bg-white p-3 rounded-lg border border-indigo-100 text-xs">
                        <p className="text-[10px] font-bold uppercase text-indigo-600 flex items-center gap-1">
                          <Link2 className="w-3 h-3" /> Suggested Internal Links (Verified Site Paths)
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {aiDraft.internalLinkSuggestions.map((lnk, idx) => (
                            <li key={idx} className="text-gray-700">
                              <span className="font-semibold">"{lnk.anchorText}"</span> →{' '}
                              <span className="font-mono text-[#006B3C]">{lnk.targetPath}</span>{' '}
                              <span className="text-gray-500">({lnk.reason})</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {aiDraft.cannibalizationWarnings?.length > 0 && (
                      <div className="bg-amber-50 p-3 rounded-lg border border-amber-200 text-xs text-amber-900">
                        <p className="font-bold">Keyword Cannibalization Alerts:</p>
                        <ul className="list-disc pl-4 mt-1">
                          {aiDraft.cannibalizationWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Google SERP Preview */}
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200">
                  <p className="text-[10px] uppercase font-bold text-gray-500 mb-1.5 flex items-center gap-1">
                    <Globe className="w-3 h-3" /> Live Google Search Snippet Preview
                  </p>
                  <p className="text-[11px] text-emerald-800 font-mono truncate">
                    {draft.canonicalUrl}
                  </p>
                  <p className="text-sm font-semibold text-blue-700 hover:underline truncate mt-0.5">
                    {draft.seoTitle || '(Missing SEO Title)'}
                  </p>
                  <p className="text-xs text-gray-600 line-clamp-2 mt-0.5">
                    {draft.metaDescription || '(Missing Meta Description)'}
                  </p>
                </div>

                {/* Metadata Inputs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-gray-700">SEO Title</label>
                      <span
                        className={`font-mono text-[11px] ${
                          draft.seoTitle.length >= 30 && draft.seoTitle.length <= 60
                            ? 'text-emerald-700'
                            : 'text-amber-600'
                        }`}
                      >
                        {draft.seoTitle.length} / 60 chars
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draft.seoTitle}
                      onChange={(e) => setDraft({ ...draft, seoTitle: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-gray-700">Meta Description</label>
                      <span
                        className={`font-mono text-[11px] ${
                          draft.metaDescription.length >= 120 && draft.metaDescription.length <= 160
                            ? 'text-emerald-700'
                            : 'text-amber-600'
                        }`}
                      >
                        {draft.metaDescription.length} / 160 chars
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={draft.metaDescription}
                      onChange={(e) => setDraft({ ...draft, metaDescription: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Focus Keyword</label>
                    <input
                      type="text"
                      value={draft.focusKeyword}
                      onChange={(e) => setDraft({ ...draft, focusKeyword: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      Secondary Keywords (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={secondaryKwInput}
                      onChange={(e) => setSecondaryKwInput(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">URL Path / Slug</label>
                    <input
                      type="text"
                      value={draft.path}
                      onChange={(e) => setDraft({ ...draft, path: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Canonical URL</label>
                    <input
                      type="text"
                      value={draft.canonicalUrl}
                      onChange={(e) => setDraft({ ...draft, canonicalUrl: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Open Graph Title</label>
                    <input
                      type="text"
                      value={draft.ogTitle}
                      onChange={(e) => setDraft({ ...draft, ogTitle: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Social Sharing Image URL</label>
                    <input
                      type="text"
                      value={draft.ogImage}
                      onChange={(e) => setDraft({ ...draft, ogImage: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-bold text-gray-700 mb-1">
                      Open Graph Description
                    </label>
                    <input
                      type="text"
                      value={draft.ogDescription}
                      onChange={(e) => setDraft({ ...draft, ogDescription: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">H1 Heading</label>
                    <input
                      type="text"
                      value={draft.h1Heading || ''}
                      onChange={(e) => setDraft({ ...draft, h1Heading: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Robots Indexing</label>
                      <select
                        value={draft.robotsIndex}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            robotsIndex: e.target.value as 'index' | 'noindex'
                          })
                        }
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                      >
                        <option value="index">index (Allow Google)</option>
                        <option value="noindex">noindex (Hide)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Robots Follow</label>
                      <select
                        value={draft.robotsFollow}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            robotsFollow: e.target.value as 'follow' | 'nofollow'
                          })
                        }
                        className="w-full px-2.5 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                      >
                        <option value="follow">follow</option>
                        <option value="nofollow">nofollow</option>
                      </select>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-bold text-gray-700 mb-1">
                      On-Page Content / SEO Copy
                    </label>
                    <textarea
                      rows={3}
                      value={draft.bodyContent || ''}
                      onChange={(e) => setDraft({ ...draft, bodyContent: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {/* Image Alt Texts */}
                {draft.imageAlts && draft.imageAlts.length > 0 && (
                  <div className="border-t border-gray-100 pt-3 space-y-2">
                    <p className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#006B3C]" />
                      <span>Image Alt Text Optimization ({draft.imageAlts.length} images)</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {draft.imageAlts.slice(0, 6).map((img, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2 rounded-lg border border-gray-200 bg-gray-50"
                        >
                          <img
                            src={img.url}
                            alt={img.alt || 'Preview'}
                            className="w-10 h-10 rounded object-cover shrink-0 bg-white border border-gray-200"
                          />
                          <input
                            type="text"
                            value={img.alt}
                            placeholder={`Describe image #${idx + 1}...`}
                            onChange={(e) => {
                              const next = [...(draft.imageAlts || [])];
                              next[idx] = { ...next[idx], alt: e.target.value };
                              setDraft({ ...draft, imageAlts: next });
                            }}
                            className="flex-1 px-2 py-1.5 border border-gray-300 rounded text-xs bg-white"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Live SEO Analysis Breakdown */}
              {currentAudit && (
                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-gray-900">Live Page SEO Analysis</h3>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-gray-500">Words: {currentAudit.wordCount}</span>
                      <span className="text-gray-500">
                        Internal links: {currentAudit.internalLinksCount}
                      </span>
                      <ScoreBadge score={currentAudit.score} />
                    </div>
                  </div>

                  {currentAudit.issues.length === 0 ? (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>No SEO defects detected on this page!</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {currentAudit.issues.map((issue) => (
                        <div
                          key={issue.id}
                          className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                            issue.severity === 'critical'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : issue.severity === 'warning'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-sky-50 border-sky-200 text-sky-900'
                          }`}
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">{issue.message}</p>
                            <p className="opacity-85 mt-0.5">{issue.recommendation}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
