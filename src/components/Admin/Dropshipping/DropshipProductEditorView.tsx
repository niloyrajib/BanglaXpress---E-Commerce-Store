import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Eye,
  ExternalLink,
  Search,
  Save,
  Send,
  Globe
} from 'lucide-react';
import { Product } from '../../../types';
import {
  DropshipBootstrapPayload,
  ImportedProductRecord,
  PricingPreset,
  PublishingWorkflowStatus,
  RolePermissions
} from '../../../types/dropship';
import { dropshipApi, previewBangladeshPricingClient } from '../../../utils/dropshipClient';
import { OFFICIAL_CATEGORIES } from '../../../utils/categoryTaxonomy';
import { SortableMediaGallery, normalizeMediaItems } from '../SortableMediaGallery';

interface DropshipProductEditorViewProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  onPublishProductToStore: (product: Product) => void;
  showToast: (msg: string) => void;
  initialSelectedId?: string | null;
  onClearInitialSelectedId?: () => void;
}

export const DropshipProductEditorView: React.FC<DropshipProductEditorViewProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  onPublishProductToStore,
  showToast,
  initialSelectedId,
  onClearInitialSelectedId
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | PublishingWorkflowStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId || null);

  // Editable draft form state
  const [draft, setDraft] = useState<ImportedProductRecord | null>(null);
  const [manualPriceInput, setManualPriceInput] = useState<string>('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newSpecKey, setNewSpecKey] = useState('');
  const [newSpecVal, setNewSpecVal] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Gemini AI Assist State
  const [isAiRunning, setIsAiRunning] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<{
    suggestedTitleEn: string;
    suggestedTitleBn: string;
    shortDescriptionEn: string;
    seoDescriptionEn: string;
    banglaDescription: string;
    summarizedSpecifications: Record<string, string>;
    suggestedCategory: string;
    suggestedTags: string[];
    seoMetaTitle: string;
    seoMetaDescription: string;
    faqs: Array<{ question: string; answer: string }>;
    modelUsed: string;
  } | null>(null);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      if (onClearInitialSelectedId) onClearInitialSelectedId();
    }
  }, [initialSelectedId, onClearInitialSelectedId]);

  const activeRecord = useMemo(
    () => bootstrap.importedProducts.find((p) => p.id === selectedId) || null,
    [bootstrap.importedProducts, selectedId]
  );

  useEffect(() => {
    if (activeRecord) {
      setDraft(JSON.parse(JSON.stringify(activeRecord)));
      setManualPriceInput(
        activeRecord.pricing.manualOverridePriceBDT !== null
          ? String(activeRecord.pricing.manualOverridePriceBDT)
          : ''
      );
      setAiSuggestion(null);
    } else {
      setDraft(null);
    }
  }, [activeRecord]);

  const filteredList = useMemo(() => {
    return bootstrap.importedProducts.filter((p) => {
      if (statusFilter !== 'all' && p.approvalStatus !== statusFilter) return false;
      if (supplierFilter !== 'all' && p.supplierId !== supplierFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        if (
          !p.title.toLowerCase().includes(q) &&
          !p.sku.toLowerCase().includes(q) &&
          !p.supplierProductId.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [bootstrap.importedProducts, statusFilter, supplierFilter, searchTerm]);

  // Live recalculated Bangladesh Pricing Breakdown for the editor
  const livePricing = useMemo(() => {
    if (!draft) return null;
    const rule =
      bootstrap.pricingRules.find(
        (r) => r.isActive && r.scope === 'category' && r.category === draft.category
      ) ||
      bootstrap.pricingRules.find(
        (r) => r.isActive && r.scope === 'supplier' && r.supplierId === draft.supplierId
      ) ||
      bootstrap.pricingRules.find((r) => r.isActive && r.scope === 'global') ||
      bootstrap.pricingRules[0];

    if (!rule) return draft.pricing;
    const manualNum =
      manualPriceInput.trim() !== '' && Number(manualPriceInput) > 0
        ? Number(manualPriceInput)
        : null;

    return previewBangladeshPricingClient({
      supplierPrice: draft.pricing.supplierPrice,
      supplierCurrency: draft.pricing.supplierCurrency,
      rule,
      rates: bootstrap.exchangeRates,
      presetOverride: draft.pricingPreset,
      manualOverridePriceBDT: manualNum
    });
  }, [draft, manualPriceInput, bootstrap.pricingRules, bootstrap.exchangeRates]);

  const handleRunAiAssist = async (
    task: 'full_enrichment' | 'translate_bn' | 'seo_only' | 'faqs_only'
  ) => {
    if (!draft) return;
    setIsAiRunning(true);
    try {
      const supplierName =
        bootstrap.suppliers.find((s) => s.id === draft.supplierId)?.name || draft.supplierId;
      const res = await dropshipApi.runAiAssist({
        task,
        targetLanguage: 'both',
        supplierName,
        supplierTitle: draft.title,
        supplierDescription: draft.description,
        specifications: draft.specifications,
        currency: draft.pricing.supplierCurrency,
        supplierPrice: draft.pricing.supplierPrice
      });
      setAiSuggestion(res);
      showToast('Gemini AI suggestions generated — review before applying.');
    } catch (err: any) {
      showToast(err?.message || 'Gemini AI assistant request failed.');
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleApplyAiSuggestion = () => {
    if (!draft || !aiSuggestion) return;
    setDraft({
      ...draft,
      title: aiSuggestion.suggestedTitleEn || draft.title,
      banglaTitle: aiSuggestion.suggestedTitleBn || draft.banglaTitle,
      shortDescription: aiSuggestion.shortDescriptionEn || draft.shortDescription,
      description: aiSuggestion.seoDescriptionEn || draft.description,
      banglaDescription: aiSuggestion.banglaDescription || draft.banglaDescription,
      specifications:
        Object.keys(aiSuggestion.summarizedSpecifications).length > 0
          ? aiSuggestion.summarizedSpecifications
          : draft.specifications,
      category: aiSuggestion.suggestedCategory || draft.category,
      tags: aiSuggestion.suggestedTags.length > 0 ? aiSuggestion.suggestedTags : draft.tags,
      seoMetaTitle: aiSuggestion.seoMetaTitle || draft.seoMetaTitle,
      seoMetaDescription: aiSuggestion.seoMetaDescription || draft.seoMetaDescription,
      faqs: aiSuggestion.faqs.map((f, idx) => ({
        id: `faq_ai_${Date.now()}_${idx}`,
        question: f.question,
        answer: f.answer
      }))
    });
    setAiSuggestion(null);
    showToast('AI-generated fields applied to editor. Review and click Save.');
  };

  const handleSaveWithStatus = async (targetStatus: PublishingWorkflowStatus) => {
    if (!draft || !livePricing) return;
    if (targetStatus === 'published' && !permissions.canPublishProducts) {
      showToast('Only Super Admin or Product Manager can approve and publish products live.');
      return;
    }

    setIsSaving(true);
    try {
      const manualNum =
        manualPriceInput.trim() !== '' && Number(manualPriceInput) > 0
          ? Number(manualPriceInput)
          : null;

      const resolvedBxId =
        targetStatus === 'published' ? draft.bxProductId || `bx_ds_${draft.id}` : draft.bxProductId;

      const res = await dropshipApi.updateImportedProduct(draft.id, {
        bxProductId: resolvedBxId,
        title: draft.title,
        banglaTitle: draft.banglaTitle,
        description: draft.description,
        banglaDescription: draft.banglaDescription,
        shortDescription: draft.shortDescription,
        seoMetaTitle: draft.seoMetaTitle,
        seoMetaDescription: draft.seoMetaDescription,
        faqs: draft.faqs,
        specifications: draft.specifications,
        category: draft.category,
        brand: draft.brand,
        sku: draft.sku,
        images: draft.images,
        thumbnailUrl: draft.thumbnailUrl,
        videoUrl: draft.videoUrl,
        tags: draft.tags,
        variants: draft.variants,
        approvalStatus: targetStatus,
        fulfilmentMethod: draft.fulfilmentMethod || 'traditional_dropshipping',
        forwardingAgentName: draft.forwardingAgentName || '',
        pricingPreset: draft.pricingPreset,
        lockSellingPrice: draft.lockSellingPrice,
        stockPreference: draft.stockPreference,
        manualStockCount: draft.manualStockCount,
        manualOverridePriceBDT: manualNum
      });
      onBootstrapUpdate(res.bootstrap);

      // When explicitly published, push into BanglaXpress live storefront Product state
      if (targetStatus === 'published') {
        const saved = res.importedProduct;
        const finalPrice = saved.pricing.finalSellingPriceBDT;
        const compareAt = Math.max(finalPrice + 100, saved.pricing.promotionalCompareAtBDT);
        const discountPercent = Math.max(
          0,
          Math.round(((compareAt - finalPrice) / compareAt) * 100)
        );
        const stockCount =
          saved.stockPreference === 'manual_override'
            ? Number(saved.manualStockCount ?? 25)
            : Number(saved.availableStock ?? 25);

        const galleryImages = saved.images.length > 0
          ? saved.images
          : saved.thumbnailUrl
          ? [saved.thumbnailUrl]
          : [];
        const mainImg = saved.thumbnailUrl || galleryImages[0] || '';
        const orderedImages = mainImg
          ? [mainImg, ...galleryImages.filter((g) => g !== mainImg)]
          : galleryImages;
        const fulfilmentModel = saved.fulfilmentMethod || 'traditional_dropshipping';

        const storeProduct: Product = {
          id: saved.bxProductId || `bx_ds_${saved.id}`,
          name: saved.title,
          banglaName: saved.banglaTitle || saved.title,
          slug: `${saved.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${saved.sku.toLowerCase()}`,
          category: saved.category,
          brand: saved.brand || 'BanglaXpress Import',
          price: finalPrice,
          originalPrice: compareAt,
          discountPercent,
          rating: 4.8,
          reviewCount: 0,
          images: orderedImages,
          inStock: stockCount > 0,
          stockCount,
          soldCount: 0,
          sku: saved.sku,
          shortDescription: saved.shortDescription || saved.title,
          description: saved.description,
          banglaDescription: saved.banglaDescription,
          features: Object.entries(saved.specifications).map(([k, v]) => `${k}: ${v}`).slice(0, 6),
          specifications: saved.specifications,
          warranty: 'Verified Seller Quality Check',
          faqs: saved.faqs,
          variants:
            saved.variants.length > 0
              ? saved.variants.map((v) => ({
                  id: v.id,
                  title: v.title,
                  price: finalPrice,
                  sku: v.sku || saved.sku,
                  inventory: v.stockQty ?? stockCount,
                  image: v.image,
                  options: v.options
                }))
              : undefined,
          tags: saved.tags,
          status: 'active',
          dropshipApprovalStatus: 'published',
          dropshipImportedRecordId: saved.id,
          dropship: {
            platform: saved.supplierId,
            sourceUrl: saved.supplierProductUrl,
            sourceId: saved.supplierProductId,
            supplierName: bootstrap.suppliers.find((s) => s.id === saved.supplierId)?.name,
            sourceCurrency: saved.pricing.supplierCurrency,
            sourcePrice: saved.pricing.supplierPrice,
            shippingCost:
              saved.pricing.internationalShippingBDT + saved.pricing.domesticLogisticsBDT,
            shippingDays:
              fulfilmentModel === 'sourcing_local_fulfilment'
                ? '1 - 3 Business Days (BanglaXpress BD Stock)'
                : saved.specifications['Estimated Delivery'] || '7 - 15 Business Days (Global Express)',
            moq: Number(saved.specifications['MOQ'] || 1),
            processingTime: saved.specifications['Processing Time'] || undefined,
            fulfilmentModel,
            forwardingAgentName: saved.forwardingAgentName,
            importedAt: saved.createdAt
          }
        };

        onPublishProductToStore(storeProduct);
        showToast('Approved & Published live to BanglaXpress Storefront!');
      } else {
        showToast(
          targetStatus === 'draft'
            ? 'Saved as Draft (hidden from BanglaXpress storefront).'
            : 'Updated as Pending Approval (awaiting publish sign-off).'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await dropshipApi.deleteImportedProduct(id);
      onBootstrapUpdate(res.bootstrap);
      if (selectedId === id) setSelectedId(null);
      showToast('Imported draft removed.');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.');
    }
  };

  // RENDER LIST VIEW WHEN NO PRODUCT SELECTED
  if (!draft) {
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Imported Products & Approval Queue</h2>
            <p className="text-xs text-slate-500">
              All newly imported supplier items start as Draft or Pending Approval and stay hidden until published.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title, SKU, ID..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-neutral-300 text-xs w-48"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="published">Published Live</option>
            </select>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white font-semibold"
            >
              <option value="all">All Suppliers</option>
              {bootstrap.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
          {filteredList.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No imported products match the current filters. Use Product Import to bring in products from connected suppliers.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5 text-right">Supplier Cost</th>
                    <th className="px-4 py-2.5 text-right">Landed Cost</th>
                    <th className="px-4 py-2.5 text-right">BX Price</th>
                    <th className="px-4 py-2.5 text-right">Est. Profit</th>
                    <th className="px-4 py-2.5 text-right">Stock</th>
                    <th className="px-4 py-2.5">Workflow</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredList.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 max-w-[260px]">
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              className="w-9 h-9 rounded-lg object-cover border border-neutral-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{item.title}</p>
                            <p className="text-[10px] font-mono text-slate-500 truncate">
                              {item.sku} • {item.category}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 uppercase font-semibold text-[11px] text-slate-700">
                        {item.supplierId}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {item.pricing.supplierCurrency} {item.pricing.supplierPrice}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        ৳{item.pricing.estimatedLandedCostBDT.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        ৳{item.pricing.finalSellingPriceBDT.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#006B3C]">
                        ৳{item.pricing.expectedProfitBDT.toLocaleString()} ({item.pricing.profitMarginPercent}%)
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {item.syncStatus === 'unavailable' ? (
                          <span className="text-[#E31B23] font-bold">Unavailable</span>
                        ) : item.availableStock !== null ? (
                          item.availableStock
                        ) : (
                          'Unconfirmed'
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            item.approvalStatus === 'published'
                              ? 'bg-emerald-50 text-[#006B3C] border border-emerald-200'
                              : item.approvalStatus === 'pending_approval'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-neutral-100 text-slate-700 border border-neutral-200'
                          }`}
                        >
                          {item.approvalStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className="px-2.5 py-1 rounded bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Edit & Price
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-[#E31B23] hover:bg-rose-50 cursor-pointer"
                            title="Delete imported record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // FULL PRODUCT EDITOR VIEW
  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold text-slate-700 hover:bg-neutral-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Queue
          </button>
          <div>
            <h2 className="text-sm font-bold text-slate-900 truncate max-w-md">{draft.title}</h2>
            <p className="text-[11px] text-slate-500 font-mono">
              {draft.supplierId.toUpperCase()} • Source ID: {draft.supplierProductId} • Status:{' '}
              <strong>{draft.approvalStatus}</strong>
            </p>
          </div>
        </div>
        <a
          href={draft.supplierProductUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#006B3C] hover:underline"
        >
          Original Supplier Page <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        {/* MAIN EDITOR COLUMN */}
        <div className="xl:col-span-2 space-y-5">
          {/* GEMINI AI ASSISTANT */}
          <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#006B3C]" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Gemini Catalog Enrichment & Localization Assistant
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Strictly grounded in retrieved supplier title, description, and specs — never invents missing technical claims.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={isAiRunning}
                  onClick={() => handleRunAiAssist('full_enrichment')}
                  className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isAiRunning ? 'Generating...' : 'Optimize EN + BN + SEO + FAQs'}
                </button>
                <button
                  type="button"
                  disabled={isAiRunning}
                  onClick={() => handleRunAiAssist('translate_bn')}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  Translate to Bangla
                </button>
              </div>
            </div>

            {aiSuggestion && (
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#006B3C]">
                    AI Draft Preview ({aiSuggestion.modelUsed}) — Review Before Applying
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAiSuggestion(null)}
                      className="px-2.5 py-1 rounded border border-neutral-300 bg-white text-[11px] cursor-pointer"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyAiSuggestion}
                      className="px-3 py-1 rounded bg-[#006B3C] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Apply to Editor Fields
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                    <p className="font-bold text-slate-500">Suggested EN Title</p>
                    <p className="text-slate-900 font-semibold mt-0.5">{aiSuggestion.suggestedTitleEn}</p>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                    <p className="font-bold text-slate-500">Suggested Bangla Title</p>
                    <p className="text-slate-900 font-semibold mt-0.5">{aiSuggestion.suggestedTitleBn}</p>
                  </div>
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-emerald-100 text-[11px]">
                  <p className="font-bold text-slate-500">Category & Tags</p>
                  <p className="text-slate-800 mt-0.5">
                    {aiSuggestion.suggestedCategory} • {aiSuggestion.suggestedTags.join(', ')}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* TITLES & DESCRIPTIONS */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 text-xs">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide border-b border-neutral-100 pb-2">
              Catalog Copy & Localization
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">BanglaXpress Title (EN) *</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Bangla Title (বাংলা নাম)</label>
                <input
                  type="text"
                  value={draft.banglaTitle || ''}
                  onChange={(e) => setDraft({ ...draft, banglaTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category</label>
                <select
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                >
                  {OFFICIAL_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Brand</label>
                <input
                  type="text"
                  value={draft.brand}
                  onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">BanglaXpress SKU</label>
                <input
                  type="text"
                  value={draft.sku}
                  onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Short Description</label>
              <input
                type="text"
                value={draft.shortDescription}
                onChange={(e) => setDraft({ ...draft, shortDescription: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Detailed Description (EN)</label>
                <textarea
                  rows={5}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Bangla Description (বাংলা বিবরণ)</label>
                <textarea
                  rows={5}
                  value={draft.banglaDescription || ''}
                  onChange={(e) => setDraft({ ...draft, banglaDescription: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">SEO Meta Title</label>
                <input
                  type="text"
                  value={draft.seoMetaTitle || ''}
                  onChange={(e) => setDraft({ ...draft, seoMetaTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={draft.tags.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      tags: e.target.value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean)
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
            </div>
          </div>

          {/* MEDIA GALLERY */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Images & Media ({draft.images.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Drag and drop images to rearrange their order. The first image will be used as the cover image.
              </span>
            </div>
            <SortableMediaGallery
              compact
              items={normalizeMediaItems(
                draft.thumbnailUrl && draft.images.includes(draft.thumbnailUrl)
                  ? [draft.thumbnailUrl, ...draft.images.filter((g) => g !== draft.thumbnailUrl)]
                  : draft.images,
                undefined,
                'url'
              )}
              onReorder={(nextItems) => {
                const urls = nextItems.map((m) => m.url);
                setDraft({
                  ...draft,
                  images: urls,
                  thumbnailUrl: urls[0] || ''
                });
              }}
              onSetCover={(mediaId) => {
                const current = normalizeMediaItems(
                  draft.thumbnailUrl && draft.images.includes(draft.thumbnailUrl)
                    ? [draft.thumbnailUrl, ...draft.images.filter((g) => g !== draft.thumbnailUrl)]
                    : draft.images,
                  undefined,
                  'url'
                );
                const idx = current.findIndex((m) => m.id === mediaId);
                if (idx >= 0) {
                  const chosen = current[idx].url;
                  const urls = [chosen, ...draft.images.filter((u) => u !== chosen)];
                  setDraft({
                    ...draft,
                    images: urls,
                    thumbnailUrl: chosen
                  });
                }
              }}
              onDelete={(mediaId) => {
                const current = normalizeMediaItems(
                  draft.thumbnailUrl && draft.images.includes(draft.thumbnailUrl)
                    ? [draft.thumbnailUrl, ...draft.images.filter((g) => g !== draft.thumbnailUrl)]
                    : draft.images,
                  undefined,
                  'url'
                );
                const idx = current.findIndex((m) => m.id === mediaId);
                if (idx >= 0) {
                  const remaining = current.filter((_, i) => i !== idx).map((m) => m.url);
                  setDraft({
                    ...draft,
                    images: remaining,
                    thumbnailUrl: remaining[0] || ''
                  });
                }
              }}
            />
            <div className="flex gap-2">
              <input
                type="url"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                placeholder="Add image URL..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newImageUrl.trim()) return;
                  const next = [...draft.images, newImageUrl.trim()];
                  setDraft({
                    ...draft,
                    images: next,
                    thumbnailUrl: draft.thumbnailUrl || next[0]
                  });
                  setNewImageUrl('');
                }}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 font-semibold cursor-pointer"
              >
                Add Image
              </button>
            </div>
          </div>

          {/* SPECIFICATIONS & FAQS */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4 text-xs">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              Specifications & Storefront FAQs
            </h3>
            <div className="space-y-1.5">
              {Object.entries(draft.specifications).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={k}
                    className="w-1/3 px-2.5 py-1.5 rounded border border-neutral-200 bg-neutral-50 font-semibold"
                  />
                  <input
                    type="text"
                    value={v}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        specifications: { ...draft.specifications, [k]: e.target.value }
                      })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded border border-neutral-300"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const copy = { ...draft.specifications };
                      delete copy[k];
                      setDraft({ ...draft, specifications: copy });
                    }}
                    className="p-1.5 text-slate-400 hover:text-[#E31B23] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newSpecKey}
                  onChange={(e) => setNewSpecKey(e.target.value)}
                  placeholder="Spec key (e.g. Weight)"
                  className="w-1/3 px-2.5 py-1.5 rounded border border-neutral-300"
                />
                <input
                  type="text"
                  value={newSpecVal}
                  onChange={(e) => setNewSpecVal(e.target.value)}
                  placeholder="Spec value"
                  className="flex-1 px-2.5 py-1.5 rounded border border-neutral-300"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newSpecKey.trim() || !newSpecVal.trim()) return;
                    setDraft({
                      ...draft,
                      specifications: {
                        ...draft.specifications,
                        [newSpecKey.trim()]: newSpecVal.trim()
                      }
                    });
                    setNewSpecKey('');
                    setNewSpecVal('');
                  }}
                  className="px-3 py-1.5 rounded bg-neutral-100 hover:bg-neutral-200 font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            {draft.faqs.length > 0 && (
              <div className="border-t border-neutral-100 pt-3 space-y-2">
                <p className="font-bold text-slate-700">Customer FAQs ({draft.faqs.length})</p>
                {draft.faqs.map((faq, idx) => (
                  <div key={faq.id} className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200 space-y-1">
                    <input
                      type="text"
                      value={faq.question}
                      onChange={(e) => {
                        const next = [...draft.faqs];
                        next[idx] = { ...next[idx], question: e.target.value };
                        setDraft({ ...draft, faqs: next });
                      }}
                      className="w-full px-2 py-1 rounded border border-neutral-200 bg-white font-semibold"
                    />
                    <textarea
                      rows={2}
                      value={faq.answer}
                      onChange={(e) => {
                        const next = [...draft.faqs];
                        next[idx] = { ...next[idx], answer: e.target.value };
                        setDraft({ ...draft, faqs: next });
                      }}
                      className="w-full px-2 py-1 rounded border border-neutral-200 bg-white"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT STICKY STUDIO: PUBLISHING WORKFLOW + BANGLADESH PRICING */}
        <div className="space-y-5">
          {/* WORKFLOW ACTIONS */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Publishing & Visibility</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  draft.approvalStatus === 'published'
                    ? 'bg-emerald-50 text-[#006B3C] border border-emerald-200'
                    : draft.approvalStatus === 'pending_approval'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : 'bg-neutral-100 text-slate-700 border border-neutral-200'
                }`}
              >
                {draft.approvalStatus.replace('_', ' ')}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {draft.approvalStatus === 'published'
                ? `Published on BanglaXpress Storefront (ID: ${draft.bxProductId}).`
                : 'Currently hidden from BanglaXpress storefront customers until explicitly published.'}
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={isSaving || !permissions.canImportAndEditProducts}
                onClick={() => handleSaveWithStatus('draft')}
                className="w-full py-2 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 font-semibold text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save as Draft (Hidden)
              </button>
              <button
                type="button"
                disabled={isSaving || !permissions.canImportAndEditProducts}
                onClick={() => handleSaveWithStatus('pending_approval')}
                className="w-full py-2 px-3 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 font-bold text-amber-900 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Submit for Pending Approval
              </button>
              <button
                type="button"
                disabled={isSaving || !permissions.canPublishProducts}
                onClick={() => handleSaveWithStatus('published')}
                className="w-full py-2.5 px-3 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" /> Approve & Publish to Storefront
              </button>
            </div>
          </div>

          {/* BANGLADESH LANDED COST & PRICING ENGINE */}
          {livePricing && (
            <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Bangladesh Pricing Calculator</h3>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, lockSellingPrice: !draft.lockSellingPrice })}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                    draft.lockSellingPrice
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-neutral-50 text-slate-600 border-neutral-200'
                  }`}
                >
                  {draft.lockSellingPrice ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {draft.lockSellingPrice ? 'Price Locked' : 'Unlocked'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Formula Preset</label>
                  <select
                    value={draft.pricingPreset}
                    onChange={(e) =>
                      setDraft({ ...draft, pricingPreset: e.target.value as PricingPreset })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white"
                  >
                    <option value="percentage_markup">Percentage Markup</option>
                    <option value="fixed_markup">Fixed Markup (৳)</option>
                    <option value="cost_plus_profit">Cost + Profit</option>
                    <option value="custom">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Manual Override (৳)
                  </label>
                  <input
                    type="number"
                    value={manualPriceInput}
                    onChange={(e) => setManualPriceInput(e.target.value)}
                    placeholder={`Auto: ৳${livePricing.calculatedSellingPriceBDT}`}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
                  />
                </div>
              </div>

              <div className="bg-neutral-50 rounded-xl border border-neutral-200 p-3.5 space-y-1.5 font-mono tabular-nums text-[11px]">
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">Supplier Unit Cost</span>
                  <span>
                    {livePricing.supplierCurrency} {livePricing.supplierPrice} × {livePricing.exchangeRateUsed}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">Converted Cost (BDT)</span>
                  <span>৳{livePricing.convertedCostBDT.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">Int'l Shipping + Customs</span>
                  <span>
                    ৳{(livePricing.internationalShippingBDT + livePricing.customsDutyBDT).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span className="font-sans">Domestic Delivery + Ops + Fee</span>
                  <span>
                    ৳
                    {(
                      livePricing.domesticLogisticsBDT +
                      livePricing.operationalCostBDT +
                      livePricing.paymentProcessingFeeBDT
                    ).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 border-t border-neutral-200 pt-1.5">
                  <span className="font-sans">Estimated Landed Cost</span>
                  <span>৳{livePricing.estimatedLandedCostBDT.toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-[#006B3C] text-xs pt-0.5">
                  <span className="font-sans">Final Selling Price</span>
                  <span>৳{livePricing.finalSellingPriceBDT.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span className="font-sans">Expected Profit / Margin</span>
                  <span>
                    ৳{livePricing.expectedProfitBDT.toLocaleString()} ({livePricing.profitMarginPercent}%)
                  </span>
                </div>
              </div>

              {livePricing.belowMinimumMargin && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-[#E31B23] font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Profit margin ({livePricing.profitMarginPercent}%) is below minimum safeguard!
                </div>
              )}
            </div>
          )}

          {/* STOCK & SYNC PREFERENCE */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs">
            <h3 className="font-bold text-slate-900">Inventory & Sync Policy</h3>
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={draft.stockPreference === 'sync_with_supplier'}
                  onChange={() => setDraft({ ...draft, stockPreference: 'sync_with_supplier' })}
                />
                <span>Sync stock automatically from supplier API</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  checked={draft.stockPreference === 'manual_override'}
                  onChange={() => setDraft({ ...draft, stockPreference: 'manual_override' })}
                />
                <span>Manual local stock override</span>
              </label>
            </div>
            {draft.stockPreference === 'manual_override' && (
              <input
                type="number"
                value={draft.manualStockCount ?? ''}
                onChange={(e) =>
                  setDraft({ ...draft, manualStockCount: Number(e.target.value) || 0 })
                }
                placeholder="Enter confirmed stock qty"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            )}
          </div>

          {/* PRODUCT-LEVEL FULFILMENT BUSINESS MODEL */}
          <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs">
            <h3 className="font-bold text-slate-900">Fulfilment Business Model</h3>
            <p className="text-[11px] text-slate-500">
              Choose whether customer orders trigger supplier-direct dropshipping or are fulfilled from BanglaXpress local inventory via sourcing/forwarding agent.
            </p>
            <div className="space-y-2">
              <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg border border-neutral-200 hover:bg-neutral-50">
                <input
                  type="radio"
                  className="mt-0.5"
                  checked={(draft.fulfilmentMethod || 'traditional_dropshipping') === 'traditional_dropshipping'}
                  onChange={() =>
                    setDraft({ ...draft, fulfilmentMethod: 'traditional_dropshipping' })
                  }
                />
                <div>
                  <span className="font-bold text-slate-900 block">Traditional Dropshipping</span>
                  <span className="text-[11px] text-slate-500">
                    Order placed with supplier after customer checkout; supplier ships internationally.
                  </span>
                </div>
              </label>
              <label className="flex items-start gap-2 cursor-pointer p-2 rounded-lg border border-neutral-200 hover:bg-neutral-50">
                <input
                  type="radio"
                  className="mt-0.5"
                  checked={draft.fulfilmentMethod === 'sourcing_local_fulfilment'}
                  onChange={() =>
                    setDraft({ ...draft, fulfilmentMethod: 'sourcing_local_fulfilment' })
                  }
                />
                <div>
                  <span className="font-bold text-slate-900 block">
                    Sourcing & Local Fulfilment (Bangladesh)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Imported in bulk / via China-BD forwarding agent, stocked in Bangladesh & delivered locally.
                  </span>
                </div>
              </label>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Sourcing / Forwarding Agent (Optional)
              </label>
              <input
                type="text"
                value={draft.forwardingAgentName || ''}
                onChange={(e) => setDraft({ ...draft, forwardingAgentName: e.target.value })}
                placeholder="e.g. Dhaka Cargo Express / Yiwu Sourcing Partner"
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-300"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
