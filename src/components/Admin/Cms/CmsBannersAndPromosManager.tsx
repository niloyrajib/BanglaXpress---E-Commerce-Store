import React, { useState } from 'react';
import {
  Calendar,
  Check,
  Edit,
  Eye,
  Monitor,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type {
  CmsAdminBootstrapPayload,
  CmsBannerPlacement,
  CmsHeroBanner,
  CmsMediaAsset,
  CmsPageRecord,
  CmsPromotionItem,
  CmsPromotionSectionType,
  CmsRoleCapabilities,
  CmsRoleId
} from '../../../types/cms';
import {
  CmsConfirmDialog,
  cmsApiFetch,
  formatCmsDate,
  notifyCmsStorefrontUpdated,
  toDatetimeLocalValue
} from './CmsShared';

interface CmsBannersManagerProps {
  banners: CmsHeroBanner[];
  mediaAssets: CmsMediaAsset[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const CmsBannersManager: React.FC<CmsBannersManagerProps> = ({
  banners,
  mediaAssets,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [editingBanner, setEditingBanner] = useState<Partial<CmsHeroBanner> | null>(null);
  const [previewBanner, setPreviewBanner] = useState<CmsHeroBanner | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [deleteTarget, setDeleteTarget] = useState<CmsHeroBanner | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'desktop' | 'mobile' | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSaveBanner = async () => {
    if (!editingBanner) return;
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/banners',
        role,
        {
          method: 'POST',
          body: JSON.stringify(editingBanner)
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save hero banner.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      setEditingBanner(null);
      showToast(`Saved banner "${editingBanner.titleEn}".`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/banners/${deleteTarget.id}`,
        role,
        { method: 'DELETE' }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to delete banner.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Deleted banner "${deleteTarget.titleEn}".`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Hero Banner Management ({banners.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Configure responsive desktop & mobile banners with start/end scheduling dates. Expired banners hide automatically.
          </p>
        </div>
        <button
          type="button"
          disabled={!capabilities.canManageBanners}
          onClick={() =>
            setEditingBanner({
              placement: 'homepage',
              badge: 'BanglaXpress Official',
              badgeColor: 'bg-rose-600',
              titleEn: '',
              titleBn: '',
              subtitleEn: '',
              subtitleBn: '',
              desktopImageUrl: '',
              mobileImageUrl: '',
              ctaTextEn: 'Shop Now',
              ctaTextBn: 'এখনই কিনুন',
              ctaUrl: '/',
              sortOrder: banners.length + 1,
              active: true,
              startAt: null,
              endAt: null
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Hero Banner
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {banners.map((b) => (
          <div
            key={b.id}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="aspect-[16/7] bg-slate-100 relative overflow-hidden">
                <img
                  src={b.desktopImageUrl}
                  alt={b.titleEn}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/85 text-white uppercase">
                    {b.placement} #{b.sortOrder}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      b.active ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {b.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
              <div className="p-4 space-y-1.5">
                <h4 className="text-sm font-bold text-slate-900">{b.titleEn}</h4>
                <p className="text-xs text-slate-500">{b.titleBn}</p>
                <p className="text-xs text-slate-600 line-clamp-2">{b.subtitleEn}</p>
                <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span>
                    CTA: <strong className="text-rose-600">{b.ctaTextEn}</strong> →{' '}
                    <code className="font-mono">{b.ctaUrl}</code>
                  </span>
                  {(b.startAt || b.endAt) && (
                    <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                      <Calendar className="w-3 h-3" />
                      {b.startAt ? formatCmsDate(b.startAt) : 'Now'} →{' '}
                      {b.endAt ? formatCmsDate(b.endAt) : 'Always'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewBanner(b);
                  setPreviewDevice('desktop');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview
              </button>
              <button
                type="button"
                disabled={!capabilities.canManageBanners}
                onClick={() => setEditingBanner({ ...b })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                <Edit className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                disabled={!capabilities.canManageBanners}
                onClick={() => setDeleteTarget(b)}
                className="p-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Banner Modal */}
      {editingBanner && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {editingBanner.id ? 'Edit Hero Banner' : 'Create Hero Banner'}
              </h4>
              <button
                type="button"
                onClick={() => setEditingBanner(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Placement Section
                </label>
                <select
                  value={editingBanner.placement || 'homepage'}
                  onChange={(e) =>
                    setEditingBanner({
                      ...editingBanner,
                      placement: e.target.value as CmsBannerPlacement
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  <option value="homepage">Homepage Hero Slider</option>
                  <option value="category">Category Page Banner</option>
                  <option value="promotional">Promotional Banner</option>
                  <option value="campaign">Seasonal / Campaign Banner</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Display Order (#)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editingBanner.sortOrder || 1}
                  onChange={(e) =>
                    setEditingBanner({ ...editingBanner, sortOrder: Number(e.target.value) || 1 })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Title (English) *
                </label>
                <input
                  type="text"
                  value={editingBanner.titleEn || ''}
                  onChange={(e) => setEditingBanner({ ...editingBanner, titleEn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Title (বাংলা)
                </label>
                <input
                  type="text"
                  value={editingBanner.titleBn || ''}
                  onChange={(e) => setEditingBanner({ ...editingBanner, titleBn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Subtitle (English)
                </label>
                <input
                  type="text"
                  value={editingBanner.subtitleEn || ''}
                  onChange={(e) =>
                    setEditingBanner({ ...editingBanner, subtitleEn: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Subtitle (বাংলা)
                </label>
                <input
                  type="text"
                  value={editingBanner.subtitleBn || ''}
                  onChange={(e) =>
                    setEditingBanner({ ...editingBanner, subtitleBn: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Desktop Banner Image URL *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editingBanner.desktopImageUrl || ''}
                    onChange={(e) =>
                      setEditingBanner({ ...editingBanner, desktopImageUrl: e.target.value })
                    }
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setPickerTarget('desktop')}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    Media Library
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Mobile Banner Image URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editingBanner.mobileImageUrl || ''}
                    onChange={(e) =>
                      setEditingBanner({ ...editingBanner, mobileImageUrl: e.target.value })
                    }
                    placeholder="Defaults to Desktop image if left empty"
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setPickerTarget('mobile')}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    Media Library
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CTA Button Text (EN / BN)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editingBanner.ctaTextEn || ''}
                    onChange={(e) =>
                      setEditingBanner({ ...editingBanner, ctaTextEn: e.target.value })
                    }
                    placeholder="Shop Now"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                  />
                  <input
                    type="text"
                    value={editingBanner.ctaTextBn || ''}
                    onChange={(e) =>
                      setEditingBanner({ ...editingBanner, ctaTextBn: e.target.value })
                    }
                    placeholder="এখনই কিনুন"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CTA Button Link URL
                </label>
                <input
                  type="text"
                  value={editingBanner.ctaUrl || ''}
                  onChange={(e) => setEditingBanner({ ...editingBanner, ctaUrl: e.target.value })}
                  placeholder="/smart-watches or /about-us"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Schedule Start Date (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(editingBanner.startAt)}
                  onChange={(e) =>
                    setEditingBanner({
                      ...editingBanner,
                      startAt: e.target.value ? new Date(e.target.value).toISOString() : null
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Schedule End Date (Auto-hide after)
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(editingBanner.endAt)}
                  onChange={(e) =>
                    setEditingBanner({
                      ...editingBanner,
                      endAt: e.target.value ? new Date(e.target.value).toISOString() : null
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editingBanner.active !== false}
                  onChange={(e) => setEditingBanner({ ...editingBanner, active: e.target.checked })}
                />
                Banner Active (Visible within scheduled dates)
              </label>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBanner(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveBanner}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                Save Banner
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop vs Mobile Banner Preview Modal */}
      {previewBanner && (
        <div className="fixed inset-0 z-[130] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    previewDevice === 'desktop'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  Desktop View
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    previewDevice === 'mobile'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mobile View
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreviewBanner(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-slate-100 flex justify-center">
              <div
                className={`bg-white rounded-2xl overflow-hidden shadow-lg border border-slate-200 ${
                  previewDevice === 'mobile' ? 'w-[375px]' : 'w-full'
                }`}
              >
                <img
                  src={
                    previewDevice === 'mobile'
                      ? previewBanner.mobileImageUrl || previewBanner.desktopImageUrl
                      : previewBanner.desktopImageUrl
                  }
                  alt={previewBanner.titleEn}
                  className="w-full h-auto object-cover"
                />
                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{previewBanner.titleEn}</p>
                    <p className="text-xs text-slate-500">{previewBanner.subtitleEn}</p>
                  </div>
                  <span className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold shrink-0">
                    {previewBanner.ctaTextEn}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Media Picker for Banner Image */}
      {pickerTarget && editingBanner && (
        <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Choose {pickerTarget === 'desktop' ? 'Desktop' : 'Mobile'} Banner Image
              </h4>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3">
              {mediaAssets
                .filter((m) => m.mimeType.startsWith('image/'))
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (pickerTarget === 'desktop') {
                        setEditingBanner({ ...editingBanner, desktopImageUrl: m.url });
                      } else {
                        setEditingBanner({ ...editingBanner, mobileImageUrl: m.url });
                      }
                      setPickerTarget(null);
                    }}
                    className="border border-slate-200 rounded-xl overflow-hidden text-left hover:border-rose-500 cursor-pointer"
                  >
                    <img src={m.url} alt={m.altText} className="w-full h-24 object-cover" />
                    <p className="p-2 text-[11px] font-bold text-slate-800 truncate">{m.name}</p>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <CmsConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Hero Banner?"
        message={`Remove hero banner "${deleteTarget?.titleEn}"?`}
        confirmLabel="Delete Banner"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};

interface CmsPromotionsManagerProps {
  promotions: CmsPromotionItem[];
  pages: CmsPageRecord[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const PROMO_TYPES: Array<{ id: CmsPromotionSectionType; label: string }> = [
  { id: 'announcement_bar', label: 'Top Announcement Bar' },
  { id: 'homepage_section', label: 'Homepage Featured Section' },
  { id: 'special_offer_banner', label: 'Special Offer Banner' },
  { id: 'discount_campaign', label: 'Discount Campaign' },
  { id: 'seasonal_campaign', label: 'Seasonal Campaign' },
  { id: 'landing_cta', label: 'Landing CTA Strip' }
];

export const CmsPromotionsManager: React.FC<CmsPromotionsManagerProps> = ({
  promotions,
  pages,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [editingPromo, setEditingPromo] = useState<Partial<CmsPromotionItem> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CmsPromotionItem | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!editingPromo) return;
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/promotions',
        role,
        {
          method: 'POST',
          body: JSON.stringify(editingPromo)
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save promotion.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      setEditingPromo(null);
      showToast(`Saved promotion "${editingPromo.titleEn}".`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/promotions/${deleteTarget.id}`,
        role,
        { method: 'DELETE' }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to delete promotion.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Deleted "${deleteTarget.titleEn}".`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Promotional Content & Campaigns ({promotions.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Manage announcement bars, special offer banners, seasonal campaigns, and CTA blocks with schedule dates.
          </p>
        </div>
        <button
          type="button"
          disabled={!capabilities.canManagePromotions}
          onClick={() =>
            setEditingPromo({
              sectionType: 'special_offer_banner',
              badge: 'FLASH CAMPAIGN',
              titleEn: '',
              titleBn: '',
              subtitleEn: '',
              subtitleBn: '',
              ctaTextEn: 'Shop Offer',
              ctaTextBn: 'অফার দেখুন',
              ctaUrl: '/',
              targetType: 'url',
              targetValue: '/',
              bgGradient: 'from-rose-600 to-amber-600',
              active: true,
              startAt: null,
              endAt: null
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Promotion
        </button>
      </div>

      <div className="space-y-3">
        {promotions.map((promo) => (
          <div
            key={promo.id}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  <Sparkles className="w-3 h-3" />
                  {PROMO_TYPES.find((t) => t.id === promo.sectionType)?.label || promo.sectionType}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                  {promo.badge}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    promo.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {promo.active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900">{promo.titleEn}</h4>
              <p className="text-xs text-slate-500">{promo.titleBn}</p>
              <p className="text-xs text-slate-600">{promo.subtitleEn}</p>
              <div className="text-[11px] text-slate-500 flex flex-wrap gap-3 pt-1">
                <span>
                  Target ({promo.targetType}):{' '}
                  <code className="font-mono text-emerald-700">{promo.ctaUrl}</code>
                </span>
                {(promo.startAt || promo.endAt) && (
                  <span className="text-sky-700 font-semibold">
                    {promo.startAt ? formatCmsDate(promo.startAt) : 'Now'} →{' '}
                    {promo.endAt ? formatCmsDate(promo.endAt) : 'Indefinite'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!capabilities.canManagePromotions}
                onClick={() => setEditingPromo({ ...promo })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                <Edit className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                type="button"
                disabled={!capabilities.canManagePromotions}
                onClick={() => setDeleteTarget(promo)}
                className="p-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Promo Modal */}
      {editingPromo && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {editingPromo.id ? 'Edit Promotional Content' : 'New Promotional Content'}
              </h4>
              <button
                type="button"
                onClick={() => setEditingPromo(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Section Type
                </label>
                <select
                  value={editingPromo.sectionType || 'special_offer_banner'}
                  onChange={(e) =>
                    setEditingPromo({
                      ...editingPromo,
                      sectionType: e.target.value as CmsPromotionSectionType
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  {PROMO_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Badge Label
                </label>
                <input
                  type="text"
                  value={editingPromo.badge || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, badge: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Title / Message (EN) *
                </label>
                <input
                  type="text"
                  value={editingPromo.titleEn || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, titleEn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Title / Message (বাংলা)
                </label>
                <input
                  type="text"
                  value={editingPromo.titleBn || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, titleBn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Subtitle (EN)
                </label>
                <input
                  type="text"
                  value={editingPromo.subtitleEn || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, subtitleEn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Subtitle (বাংলা)
                </label>
                <input
                  type="text"
                  value={editingPromo.subtitleBn || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, subtitleBn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Target Type
                </label>
                <select
                  value={editingPromo.targetType || 'url'}
                  onChange={(e) =>
                    setEditingPromo({
                      ...editingPromo,
                      targetType: e.target.value as CmsPromotionItem['targetType']
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  <option value="url">Custom URL</option>
                  <option value="page">CMS Landing Page</option>
                  <option value="category">Product Category</option>
                  <option value="product">Specific Product</option>
                  <option value="campaign">Discount Campaign</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Quick Pick CMS Page Target
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      setEditingPromo({
                        ...editingPromo,
                        targetType: 'page',
                        ctaUrl: e.target.value,
                        targetValue: e.target.value
                      });
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">— Optional page pick —</option>
                  {pages.map((p) => (
                    <option key={p.id} value={p.slug}>
                      {p.titleEn} ({p.slug})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CTA Label (EN)
                </label>
                <input
                  type="text"
                  value={editingPromo.ctaTextEn || ''}
                  onChange={(e) => setEditingPromo({ ...editingPromo, ctaTextEn: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Destination URL
                </label>
                <input
                  type="text"
                  value={editingPromo.ctaUrl || ''}
                  onChange={(e) =>
                    setEditingPromo({
                      ...editingPromo,
                      ctaUrl: e.target.value,
                      targetValue: e.target.value
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Start Date (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(editingPromo.startAt)}
                  onChange={(e) =>
                    setEditingPromo({
                      ...editingPromo,
                      startAt: e.target.value ? new Date(e.target.value).toISOString() : null
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  End Date (Auto-expire)
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(editingPromo.endAt)}
                  onChange={(e) =>
                    setEditingPromo({
                      ...editingPromo,
                      endAt: e.target.value ? new Date(e.target.value).toISOString() : null
                    })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <label className="sm:col-span-2 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingPromo.active !== false}
                  onChange={(e) => setEditingPromo({ ...editingPromo, active: e.target.checked })}
                />
                Promotion Active on Storefront
              </label>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPromo(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save Promotion
              </button>
            </div>
          </div>
        </div>
      )}

      <CmsConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Promotion?"
        message={`Delete "${deleteTarget?.titleEn}"?`}
        confirmLabel="Delete Promotion"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
