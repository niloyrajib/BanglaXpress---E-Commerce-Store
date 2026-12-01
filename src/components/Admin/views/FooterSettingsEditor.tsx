import React, { useState } from 'react';
import {
  Phone,
  MessageCircle,
  Mail,
  MapPin,
  Tag,
  ShieldCheck,
  Truck,
  CreditCard,
  Plus,
  Trash2,
  Check,
  Globe,
  ExternalLink,
  Save,
  RotateCcw,
  Sparkles,
  Layers,
  HelpCircle,
  Info,
  Image as ImageIcon,
  Share2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  AlertCircle,
  CheckCircle2,
  Eye
} from 'lucide-react';
import { FooterSocialIconType, FooterSocialLink, ThemeConfig } from '../../../types';
import { STORE_SETTINGS } from '../../../data/mockData';
import { BanglaXpressLogo } from '../../BanglaXpressLogo';
import { SocialBrandIcon } from '../../SocialBrandIcon';
import {
  SUPPORTED_SOCIAL_PLATFORMS,
  buildDefaultFooterSocialLinks,
  getVisibleFooterSocialLinks,
  inferSocialIconFromPlatform,
  normalizeAndValidateSocialLinks,
  normalizePlatformKey,
  normalizeUrlKey,
  validateSocialUrl
} from '../../../utils/footerSocialLinks';

interface FooterSettingsEditorProps {
  footerConfig: ThemeConfig['footer'];
  onUpdateFooter: (updated: Partial<ThemeConfig['footer']>) => void;
  onSave?: () => void | Promise<{ ok?: boolean; error?: string } | void>;
  isStandalone?: boolean; // if used inside ThemeCustomizer or full Admin Tab
}

export const FooterSettingsEditor: React.FC<FooterSettingsEditorProps> = ({
  footerConfig,
  onUpdateFooter,
  onSave,
  isStandalone = false
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'social' | 'categories' | 'customerCare' | 'payments' | 'legal'>('info');

  // Social media editor states
  const [newSocialPlatform, setNewSocialPlatform] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('');
  const [newSocialIcon, setNewSocialIcon] = useState<FooterSocialIconType>('tiktok');
  const [newSocialEnabled, setNewSocialEnabled] = useState(true);
  const [addSocialError, setAddSocialError] = useState<string | null>(null);
  const [confirmDeleteSocialId, setConfirmDeleteSocialId] = useState<string | null>(null);
  const [draggedSocialIndex, setDraggedSocialIndex] = useState<number | null>(null);
  const [dragOverSocialIndex, setDragOverSocialIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  
  // Category quick-add state
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatValue, setNewCatValue] = useState('');

  // Customer care quick-add state
  const [newCareLabel, setNewCareLabel] = useState('');
  const [newCareIcon, setNewCareIcon] = useState<'truck' | 'refresh' | 'shield' | 'clock' | 'link' | 'phone'>('truck');
  const [newCareAction, setNewCareAction] = useState<'track' | 'admin' | 'none'>('none');

  // Payment method quick-add state
  const [newPaymentName, setNewPaymentName] = useState('');
  const [newPaymentColor, setNewPaymentColor] = useState('emerald');

  // Courier quick-add state
  const [newCourierName, setNewCourierName] = useState('');

  // Legal link quick-add state
  const [newLegalLabel, setNewLegalLabel] = useState('');
  const [newLegalUrl, setNewLegalUrl] = useState('#');

  // Data helpers
  const logoUrl = footerConfig.logoUrl || '';
  const logoStyle = footerConfig.logoStyle || 'badge';
  const brandName = footerConfig.brandName !== undefined ? footerConfig.brandName : 'BanglaXpress';
  const brandSuffix = footerConfig.brandSuffix !== undefined ? footerConfig.brandSuffix : '.store';
  const helpline =
    footerConfig.helpline && footerConfig.helpline !== '09678-123456'
      ? footerConfig.helpline
      : STORE_SETTINGS.phone;
  const whatsapp =
    footerConfig.whatsapp !== undefined && footerConfig.whatsapp !== '+8801700123456'
      ? footerConfig.whatsapp
      : STORE_SETTINGS.whatsapp;
  const email = footerConfig.email || STORE_SETTINGS.email;
  const address = footerConfig.address || STORE_SETTINGS.address;
  const aboutText = footerConfig.aboutText || '';
  const copyrightText =
    footerConfig.copyrightText && !footerConfig.copyrightText.includes('Aurora Modern')
      ? footerConfig.copyrightText
      : '© 2026 BanglaXpress Inc. All Rights Reserved. Powered by BanglaXpress IT.';

  const categoriesList = footerConfig.categoriesList || [
    { label: 'স্মার্টওয়াচ ও কলিং ওয়াচ (Smart Watches)', categoryName: 'Smart Watches' },
    { label: 'টিডব্লিউএস ও ব্লুটুথ ইয়ারবাডস (TWS Earbuds)', categoryName: 'Earbuds & Audio' },
    { label: 'ফাস্ট চার্জার ও পাওয়ার ব্যাংক (GaN Chargers)', categoryName: 'Power & Charging' },
    { label: 'প্রিমিয়াম বেসবল ক্যাপ (Men\'s Caps)', categoryName: "Men's Caps & Fashion" },
    { label: 'হোম ও কিচেন গ্যাজেট (Home Appliances)', categoryName: 'Home & Kitchen' },
    { label: 'গেমিং কিবোর্ড ও মাউস (Gaming Accessories)', categoryName: 'Computer & Gaming' }
  ];

  const rawCustomerCareItems = footerConfig.customerCareItems || [
    { label: 'লাইভ অর্ডার ট্র্যাকিং (Track Order)', iconType: 'truck' as const, actionType: 'track' as const },
    { label: '৭ দিনের রিটার্ন ও রিপ্লেসমেন্ট পলিসি', iconType: 'refresh' as const, actionType: 'none' as const },
    { label: 'ওয়ারেন্টি দাবি করার নিয়মাবলী', iconType: 'shield' as const, actionType: 'none' as const },
    { label: 'ডেলিভারি সময়সূচী (ঢাকা ২৪h, সারাদেশে ৪৮-৭২h)', iconType: 'clock' as const, actionType: 'none' as const },
    { label: 'Shop Admin Panel', iconType: 'user' as const, actionType: 'admin' as const }
  ];

  const customerCareItems = rawCustomerCareItems.filter(
    (item) => !item.label?.toLowerCase().includes('laravel merchant')
  );

  const paymentMethods = footerConfig.paymentMethods || [
    { name: 'Cash on Delivery', colorScheme: 'emerald' },
    { name: 'bKash বিকাশ', colorScheme: 'pink' },
    { name: 'Nagad নগদ', colorScheme: 'orange' },
    { name: 'Rocket রকেট', colorScheme: 'purple' },
    { name: 'Visa / Master', colorScheme: 'blue' }
  ];

  const rawCouriersList = footerConfig.couriersList || ['Steadfast Courier', 'Pathao Courier', 'RedX Express', 'Carry Bee'];
  const couriersList = rawCouriersList.includes('Carry Bee') ? rawCouriersList : [...rawCouriersList, 'Carry Bee'];

  const legalLinks = footerConfig.legalLinks || [
    { label: 'প্রাইভেসি পলিসি', url: '#' },
    { label: 'রিটার্ন পলিসি', url: '#' }
  ];

  const socialLinks: FooterSocialLink[] = React.useMemo(() => {
    const raw = Array.isArray(footerConfig.socialLinks)
      ? footerConfig.socialLinks
      : buildDefaultFooterSocialLinks();
    return [...raw].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [footerConfig.socialLinks]);

  const socialValidation = React.useMemo(
    () => normalizeAndValidateSocialLinks(socialLinks),
    [socialLinks]
  );

  const visiblePreviewSocialLinks = React.useMemo(
    () => getVisibleFooterSocialLinks(socialLinks),
    [socialLinks]
  );

  const commitSocialLinks = (nextLinks: FooterSocialLink[]) => {
    const reindexed = nextLinks.map((item, idx) => ({ ...item, order: idx }));
    onUpdateFooter({ socialLinks: reindexed });
    setSaveFeedback(null);
  };

  const handleUpdateSocialItem = (
    id: string,
    patch: Partial<FooterSocialLink>
  ) => {
    const updated = socialLinks.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    commitSocialLinks(updated);
  };

  const handleMoveSocialItem = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= socialLinks.length) return;
    const copy = [...socialLinks];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    commitSocialLinks(copy);
  };

  const handleDropSocialItem = (dropIndex: number) => {
    if (draggedSocialIndex === null || draggedSocialIndex === dropIndex) {
      setDraggedSocialIndex(null);
      setDragOverSocialIndex(null);
      return;
    }
    const copy = [...socialLinks];
    const [moved] = copy.splice(draggedSocialIndex, 1);
    copy.splice(dropIndex, 0, moved);
    commitSocialLinks(copy);
    setDraggedSocialIndex(null);
    setDragOverSocialIndex(null);
  };

  const handleAddSocialLink = () => {
    const platformTrimmed = newSocialPlatform.trim();
    if (!platformTrimmed) {
      setAddSocialError('Please enter a platform name (e.g., TikTok, LinkedIn, X).');
      return;
    }
    const platformKey = normalizePlatformKey(platformTrimmed);
    if (socialLinks.some((s) => normalizePlatformKey(s.platform) === platformKey)) {
      setAddSocialError(`"${platformTrimmed}" already exists in your social media list.`);
      return;
    }

    const urlCheck = validateSocialUrl(newSocialUrl);
    if (!urlCheck.valid) {
      setAddSocialError(urlCheck.error || 'Please enter a valid URL starting with https:// or http://');
      return;
    }

    const urlKey = normalizeUrlKey(urlCheck.normalized);
    if (socialLinks.some((s) => normalizeUrlKey(s.url) === urlKey)) {
      setAddSocialError('This URL is already assigned to another social platform.');
      return;
    }

    const slug = platformKey.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'social';
    const newItem: FooterSocialLink = {
      id: `social-${slug}-${Date.now().toString(36)}`,
      platform: platformTrimmed,
      url: urlCheck.normalized,
      icon: newSocialIcon,
      enabled: newSocialEnabled,
      order: socialLinks.length
    };

    commitSocialLinks([...socialLinks, newItem]);
    setNewSocialPlatform('');
    setNewSocialUrl('');
    setAddSocialError(null);
  };

  const handleDeleteSocialLink = (id: string) => {
    const filtered = socialLinks.filter((s) => s.id !== id);
    commitSocialLinks(filtered);
    setConfirmDeleteSocialId(null);
  };

  const handleResetDefaultSocialLinks = () => {
    commitSocialLinks(buildDefaultFooterSocialLinks());
    setAddSocialError(null);
    setConfirmDeleteSocialId(null);
  };

  const handleSaveFooterClick = async () => {
    setSaveFeedback(null);
    if (!socialValidation.valid) {
      setActiveTab('social');
      setSaveFeedback({
        type: 'error',
        message: socialValidation.errors[0] || 'Please fix invalid social media link fields before saving.'
      });
      return;
    }
    if (!onSave) return;
    setIsSaving(true);
    try {
      const result = await onSave();
      if (result && typeof result === 'object' && result.ok === false) {
        setSaveFeedback({
          type: 'error',
          message: result.error || 'Failed to save footer settings.'
        });
      } else {
        setSaveFeedback({
          type: 'success',
          message: 'Footer & Social Media settings saved and synced live!'
        });
      }
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unexpected error saving footer settings.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Handlers for lists
  const handleAddCategoryItem = () => {
    if (!newCatLabel.trim()) return;
    const updated = [
      ...categoriesList,
      { label: newCatLabel.trim(), categoryName: newCatValue.trim() || newCatLabel.trim() }
    ];
    onUpdateFooter({ categoriesList: updated });
    setNewCatLabel('');
    setNewCatValue('');
  };

  const handleRemoveCategoryItem = (index: number) => {
    const updated = categoriesList.filter((_, idx) => idx !== index);
    onUpdateFooter({ categoriesList: updated });
  };

  const handleAddCareItem = () => {
    if (!newCareLabel.trim()) return;
    const updated = [
      ...customerCareItems,
      { label: newCareLabel.trim(), iconType: newCareIcon, actionType: newCareAction }
    ];
    onUpdateFooter({ customerCareItems: updated });
    setNewCareLabel('');
  };

  const handleRemoveCareItem = (index: number) => {
    const updated = customerCareItems.filter((_, idx) => idx !== index);
    onUpdateFooter({ customerCareItems: updated });
  };

  const handleAddPayment = () => {
    if (!newPaymentName.trim()) return;
    const updated = [
      ...paymentMethods,
      { name: newPaymentName.trim(), colorScheme: newPaymentColor }
    ];
    onUpdateFooter({ paymentMethods: updated });
    setNewPaymentName('');
  };

  const handleRemovePayment = (index: number) => {
    const updated = paymentMethods.filter((_, idx) => idx !== index);
    onUpdateFooter({ paymentMethods: updated });
  };

  const handleAddCourier = () => {
    if (!newCourierName.trim()) return;
    const updated = [...couriersList, newCourierName.trim()];
    onUpdateFooter({ couriersList: updated });
    setNewCourierName('');
  };

  const handleRemoveCourier = (index: number) => {
    const updated = couriersList.filter((_, idx) => idx !== index);
    onUpdateFooter({ couriersList: updated });
  };

  const handleAddLegal = () => {
    if (!newLegalLabel.trim()) return;
    const updated = [...legalLinks, { label: newLegalLabel.trim(), url: newLegalUrl.trim() || '#' }];
    onUpdateFooter({ legalLinks: updated });
    setNewLegalLabel('');
    setNewLegalUrl('#');
  };

  const handleRemoveLegal = (index: number) => {
    const updated = legalLinks.filter((_, idx) => idx !== index);
    onUpdateFooter({ legalLinks: updated });
  };

  return (
    <div className={`space-y-4 ${isStandalone ? 'p-6 max-w-5xl mx-auto' : ''}`}>
      {/* Header if standalone */}
      {isStandalone && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-200">
          <div>
            <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-emerald-600" />
              <span>ওয়েবসাইট ফুটার কাস্টমাইজার (Footer Editor)</span>
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              কোনো কোডিং ছাড়াই ফুটারের ৪টি কলামের লেখা, ফোন, WhatsApp, ঠিকানা, ক্যাটাগরি লিংক, পেমেন্ট ব্যাজ ও পলিসি পরিবর্তন করুন।
            </p>
          </div>
          {onSave && (
            <button
              type="button"
              onClick={handleSaveFooterClick}
              disabled={isSaving}
              className="px-4 py-2 bg-[#008060] hover:bg-[#006e52] text-white font-bold rounded-lg text-xs flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'সংরক্ষণ হচ্ছে...' : 'সেভ ও লাইভ আপডেট করুন'}</span>
            </button>
          )}
        </div>
      )}

      {/* Save / Validation Banner */}
      {saveFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            saveFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {saveFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{saveFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveFeedback(null)}
            className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer px-1.5"
          >
            ✕
          </button>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-gray-100/80 rounded-xl border border-gray-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('info')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'info'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <Phone className="w-3.5 h-3.5 text-rose-500" />
          <span>ব্র্যান্ড ও যোগাযোগ</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('social')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'social'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <Share2 className="w-3.5 h-3.5 text-sky-600" />
          <span>Social Media Links ({visiblePreviewSocialLinks.length}/{socialLinks.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'categories'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <Tag className="w-3.5 h-3.5 text-blue-500" />
          <span>জনপ্রিয় ক্যাটাগরি মেনু ({categoriesList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('customerCare')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'customerCare'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
          <span>গ্রাহক সেবা ও পলিসি ({customerCareItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'payments'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5 text-emerald-500" />
          <span>পেমেন্ট ও কুরিয়ার</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('legal')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'legal'
              ? 'bg-white text-gray-900 shadow-2xs font-bold'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200/50'
          }`}
        >
          <Globe className="w-3.5 h-3.5 text-purple-500" />
          <span>কপিরাইট ও ফুটার লিংক</span>
        </button>
      </div>

      {/* TAB 1: BRAND & CONTACT INFO (COLUMN 1) */}
      {activeTab === 'info' && (
        <div className="space-y-4 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
          <div className="flex items-center gap-2 pb-2 border-b border-gray-100 text-xs font-bold text-gray-800">
            <span className="w-5 h-5 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-[10px]">১</span>
            <span>কলাম ১: ব্র্যান্ড তথ্য ও যোগাযোগ নম্বর</span>
          </div>

          {/* ফুটার লোগো সেটিংস (Footer Logo Settings) */}
          <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-gray-800 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-rose-500" />
                <span>ফুটার লোগো (Footer Brand Logo)</span>
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateFooter({ logoStyle: 'badge' })}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                    logoStyle === 'badge'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  White Badge Card
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateFooter({ logoStyle: 'transparent' })}
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                    logoStyle === 'transparent'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  Dark Transparent
                </button>
              </div>
            </div>

            {/* Live Preview Box */}
            <div className="p-3 bg-slate-900 rounded-lg flex items-center justify-between border border-slate-800">
              <span className="text-[10px] text-slate-400 font-mono">ফুটার লাইভ প্রিভিউ:</span>
              <div className="inline-flex items-center">
                {logoUrl ? (
                  <img src={logoUrl} alt="Footer Logo Preview" className="h-8 max-w-[180px] object-contain" />
                ) : logoStyle === 'transparent' ? (
                  <BanglaXpressLogo variant="horizontal" theme="dark" showTagline={true} />
                ) : (
                  <div className="bg-white px-3 py-1.5 rounded-lg shadow-xs">
                    <BanglaXpressLogo variant="horizontal" size="sm" showTagline={true} />
                  </div>
                )}
              </div>
            </div>

            {/* Input URL */}
            <div>
              <label className="text-[10px] text-gray-500 block mb-1">
                কাস্টম লোগো ইমেজ URL (খালি রাখলে অফিশিয়াল BanglaXpress লোগো সরাসরি প্রদর্শিত হবে)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={logoUrl}
                  onChange={(e) => onUpdateFooter({ logoUrl: e.target.value })}
                  placeholder="https://example.com/logo.png"
                  className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
                />
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => onUpdateFooter({ logoUrl: '' })}
                    className="px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg font-semibold cursor-pointer"
                  >
                    রিসেট
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                ব্র্যান্ড নাম (Brand Name)
              </label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => onUpdateFooter({ brandName: e.target.value })}
                placeholder="BanglaXpress"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1">
                ডোমেইন এক্সটেনশন / সাফিক্স
              </label>
              <input
                type="text"
                value={brandSuffix}
                onChange={(e) => onUpdateFooter({ brandSuffix: e.target.value })}
                placeholder=".store বা .com"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-gray-700 block mb-1">
              স্টোর পরিচিতি / বায়ো (About Bio)
            </label>
            <textarea
              rows={3}
              value={aboutText}
              onChange={(e) => onUpdateFooter({ aboutText: e.target.value })}
              placeholder="BanglaXpress বাংলাদেশের অন্যতম বিশ্বস্ত অনলাইন শপিং প্ল্যাটফর্ম..."
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600 leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1 mb-1">
                <Phone className="w-3.5 h-3.5 text-rose-500" />
                <span>হটলাইন নম্বর (Helpline Phone)</span>
              </label>
              <input
                type="text"
                value={helpline}
                onChange={(e) => onUpdateFooter({ helpline: e.target.value })}
                placeholder="+8801938812599"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1 mb-1">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                <span>WhatsApp নম্বর</span>
              </label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => onUpdateFooter({ whatsapp: e.target.value })}
                placeholder="+8801938812599"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1 mb-1">
                <Mail className="w-3.5 h-3.5 text-sky-500" />
                <span>সাপোর্ট ইমেইল এড্রেস</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => onUpdateFooter({ email: e.target.value })}
                placeholder="support@banglaxpress.store"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1 mb-1">
                <MapPin className="w-3.5 h-3.5 text-amber-500" />
                <span>অফিস ঠিকানা (Physical Address)</span>
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => onUpdateFooter({ address: e.target.value })}
                placeholder="Banasree Project, East Rampura, Dhaka-1219, Bangladesh"
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Quick Bridge to Social Media Links */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                {visiblePreviewSocialLinks.slice(0, 5).map((item) => (
                  <SocialBrandIcon key={item.id} icon={item.icon} size={22} />
                ))}
              </div>
              <div className="text-xs">
                <p className="font-bold text-gray-800">
                  Footer Social Media Icons ({visiblePreviewSocialLinks.length} Active)
                </p>
                <p className="text-[11px] text-gray-500">
                  Facebook, YouTube, Instagram ও অন্যান্য সোশ্যাল লিংক যোগ/এডিট ও রিঅর্ডার করুন
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('social')}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Manage Social Links</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 1B: SOCIAL MEDIA LINKS MANAGEMENT */}
      {activeTab === 'social' && (
        <div className="space-y-4">
          {/* Live Storefront Footer Preview Card */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-800">
                <Eye className="w-4 h-4 text-sky-600" />
                <span>Live Preview — Footer Column 1 Social Icons</span>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {visiblePreviewSocialLinks.length} visible on storefront
              </span>
            </div>

            <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 text-slate-400">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-start gap-2 text-slate-400">
                  <MapPin className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <span>{address}</span>
                </div>
              </div>

              <div className="pt-3 mt-1">
                {visiblePreviewSocialLinks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-3">
                    {visiblePreviewSocialLinks.map((social) => (
                      <a
                        key={social.id}
                        href={social.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${social.platform}: ${social.url}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg transition-all duration-200 hover:scale-110 hover:-translate-y-0.5"
                      >
                        <SocialBrandIcon icon={social.icon} size={30} />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] italic text-slate-500">
                    No active social icons with valid URLs. Enable or add a platform below to display icons in the footer.
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-500">
                {copyrightText}
              </div>
            </div>
          </div>

          {/* Manage Existing Social Links */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-gray-100">
              <div>
                <h3 className="text-xs font-bold text-gray-800 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-sky-600" />
                  <span>Social Media Links ({socialLinks.length})</span>
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Drag cards or use arrows to reorder icons. Toggle visibility, edit URLs, or remove entries.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDefaultSocialLinks}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restore Defaults</span>
                </button>
                {onSave && (
                  <button
                    type="button"
                    onClick={handleSaveFooterClick}
                    disabled={isSaving}
                    className="px-3 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white font-bold rounded-lg text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                )}
              </div>
            </div>

            {!socialValidation.valid && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Validation Issue:</span>
                  <span>{socialValidation.errors[0]}</span>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {socialLinks.length === 0 ? (
                <div className="p-6 text-center bg-gray-50 border border-dashed border-gray-300 rounded-xl text-xs text-gray-500">
                  No social media links configured yet. Use the form below to add Facebook, YouTube, Instagram, or other platforms.
                </div>
              ) : (
                socialLinks.map((item, idx) => {
                  const urlCheck = validateSocialUrl(item.url);
                  const isDupPlatform =
                    socialLinks.filter(
                      (other) => normalizePlatformKey(other.platform) === normalizePlatformKey(item.platform)
                    ).length > 1;
                  const isDupUrl =
                    urlCheck.valid &&
                    socialLinks.filter(
                      (other) => normalizeUrlKey(other.url) === normalizeUrlKey(item.url)
                    ).length > 1;
                  const isConfirmingDelete = confirmDeleteSocialId === item.id;

                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDraggedSocialIndex(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverSocialIndex !== idx) setDragOverSocialIndex(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverSocialIndex === idx) setDragOverSocialIndex(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropSocialItem(idx);
                      }}
                      onDragEnd={() => {
                        setDraggedSocialIndex(null);
                        setDragOverSocialIndex(null);
                      }}
                      className={`p-3 rounded-xl border transition-all ${
                        dragOverSocialIndex === idx
                          ? 'border-sky-500 bg-sky-50/40 ring-2 ring-sky-200'
                          : item.enabled
                          ? 'bg-gray-50/70 border-gray-200'
                          : 'bg-gray-100/70 border-gray-200 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                        {/* Drag handle + Order arrows + Brand Icon */}
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            title="Drag to reorder"
                            className="cursor-grab active:cursor-grabbing text-gray-400 hover:text-gray-700 p-1 rounded"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleMoveSocialItem(idx, 'up')}
                              disabled={idx === 0}
                              title="Move up"
                              className="p-0.5 text-gray-500 hover:text-gray-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSocialItem(idx, 'down')}
                              disabled={idx === socialLinks.length - 1}
                              title="Move down"
                              className="p-0.5 text-gray-500 hover:text-gray-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center border border-slate-800 shrink-0">
                            <SocialBrandIcon icon={item.icon} size={28} />
                          </div>
                        </div>

                        {/* Fields */}
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-3">
                            <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                              Platform Name
                            </label>
                            <input
                              type="text"
                              value={item.platform}
                              onChange={(e) =>
                                handleUpdateSocialItem(item.id, { platform: e.target.value })
                              }
                              placeholder="e.g. Facebook"
                              className={`w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs font-semibold outline-none ${
                                !item.platform.trim() || isDupPlatform
                                  ? 'border-rose-400 focus:border-rose-500'
                                  : 'border-gray-300 focus:border-emerald-600'
                              }`}
                            />
                            {isDupPlatform && (
                              <span className="text-[10px] text-rose-600 block mt-0.5">
                                Duplicate platform name
                              </span>
                            )}
                          </div>

                          <div className="sm:col-span-3">
                            <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                              Icon Style
                            </label>
                            <select
                              value={item.icon}
                              onChange={(e) =>
                                handleUpdateSocialItem(item.id, {
                                  icon: e.target.value as FooterSocialIconType
                                })
                              }
                              className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium outline-none focus:border-emerald-600"
                            >
                              {SUPPORTED_SOCIAL_PLATFORMS.map((opt) => (
                                <option key={opt.icon} value={opt.icon}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sm:col-span-6">
                            <label className="text-[10px] font-bold text-gray-500 uppercase block mb-0.5">
                              Destination URL
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="url"
                                value={item.url}
                                onChange={(e) =>
                                  handleUpdateSocialItem(item.id, { url: e.target.value })
                                }
                                placeholder="https://..."
                                className={`flex-1 px-2.5 py-1.5 bg-white border rounded-lg text-xs outline-none ${
                                  !urlCheck.valid || isDupUrl
                                    ? 'border-rose-400 focus:border-rose-500'
                                    : 'border-gray-300 focus:border-emerald-600'
                                }`}
                              />
                              {urlCheck.valid && (
                                <a
                                  href={urlCheck.normalized}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open link in new tab"
                                  className="p-1.5 text-gray-500 hover:text-sky-600 bg-white border border-gray-300 rounded-lg"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                            {(!urlCheck.valid || isDupUrl) && (
                              <span className="text-[10px] text-rose-600 block mt-0.5">
                                {isDupUrl ? 'Duplicate URL already exists.' : urlCheck.error}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Enable Toggle + Delete */}
                        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0 pt-1 lg:pt-4">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.enabled}
                            aria-label={`Toggle ${item.platform} visibility`}
                            onClick={() =>
                              handleUpdateSocialItem(item.id, { enabled: !item.enabled })
                            }
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <span
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                                item.enabled ? 'bg-emerald-600' : 'bg-gray-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform shadow-2xs ${
                                  item.enabled ? 'translate-x-4.5' : 'translate-x-1'
                                }`}
                              />
                            </span>
                            <span
                              className={`text-[11px] font-bold ${
                                item.enabled ? 'text-emerald-700' : 'text-gray-500'
                              }`}
                            >
                              {item.enabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </button>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSocialLink(item.id)}
                                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSocialId(null)}
                                className="px-2 py-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-[11px] font-semibold rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSocialId(item.id)}
                              title={`Remove ${item.platform}`}
                              className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Add New Social Media Platform Form */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
              <h4 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-600" />
                <span>Add New Social Media Platform</span>
              </h4>
              <span className="text-[11px] text-gray-500">
                Supports TikTok, LinkedIn, Pinterest, X, WhatsApp & custom links
              </span>
            </div>

            {/* Quick-pick chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-gray-500 mr-1">Quick Pick:</span>
              {SUPPORTED_SOCIAL_PLATFORMS.filter(
                (opt) =>
                  opt.icon !== 'globe' &&
                  !socialLinks.some(
                    (s) => normalizePlatformKey(s.platform) === normalizePlatformKey(opt.label)
                  )
              ).map((opt) => (
                <button
                  key={opt.icon}
                  type="button"
                  onClick={() => {
                    setNewSocialPlatform(opt.label);
                    setNewSocialIcon(opt.icon);
                    setNewSocialUrl(opt.defaultUrl);
                    setAddSocialError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-[11px] font-semibold text-gray-700 cursor-pointer transition-colors"
                >
                  <SocialBrandIcon icon={opt.icon} size={14} />
                  <span>+ {opt.label}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Platform Name
                </label>
                <input
                  type="text"
                  value={newSocialPlatform}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewSocialPlatform(val);
                    setNewSocialIcon(inferSocialIconFromPlatform(val));
                    setAddSocialError(null);
                  }}
                  placeholder="e.g. TikTok"
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Brand Icon
                </label>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center shrink-0">
                    <SocialBrandIcon icon={newSocialIcon} size={22} />
                  </div>
                  <select
                    value={newSocialIcon}
                    onChange={(e) => setNewSocialIcon(e.target.value as FooterSocialIconType)}
                    className="flex-1 px-2 py-1.5 border border-gray-300 rounded-lg text-xs bg-white outline-none focus:border-emerald-600"
                  >
                    {SUPPORTED_SOCIAL_PLATFORMS.map((opt) => (
                      <option key={opt.icon} value={opt.icon}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  Social Media URL (https://...)
                </label>
                <input
                  type="url"
                  value={newSocialUrl}
                  onChange={(e) => {
                    setNewSocialUrl(e.target.value);
                    setAddSocialError(null);
                  }}
                  placeholder={
                    SUPPORTED_SOCIAL_PLATFORMS.find((p) => p.icon === newSocialIcon)?.placeholder ||
                    'https://...'
                  }
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-gray-700 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={newSocialEnabled}
                    onChange={(e) => setNewSocialEnabled(e.target.checked)}
                    className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Active</span>
                </label>
              </div>
            </div>

            {addSocialError && (
              <div className="p-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>{addSocialError}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddSocialLink}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Social Platform</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: POPULAR CATEGORIES (COLUMN 2) */}
      {activeTab === 'categories' && (
        <div className="space-y-4 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between pb-2 border-b border-gray-100 text-xs font-bold text-gray-800">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px]">২</span>
              <span>কলাম ২: জনপ্রিয় ক্যাটাগরি মেনু</span>
            </div>
            <span className="text-[11px] font-normal text-gray-500">
              ক্লিক করলে গ্রাহক সংশ্লিষ্ট ক্যাটাগরির প্রোডাক্টে যাবে
            </span>
          </div>

          <div>
            <label className="text-[11px] font-bold text-gray-700 block mb-1">
              কলাম শিরোনাম (Header Title)
            </label>
            <input
              type="text"
              value={footerConfig.categoriesTitle || 'জনপ্রিয় ক্যাটাগরি'}
              onChange={(e) => onUpdateFooter({ categoriesTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
            />
          </div>

          {/* Current Category Items */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-700 block">
              বিদ্যমান ক্যাটাগরি তালিকা ({categoriesList.length})
            </label>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {categoriesList.map((cat, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 p-2 bg-gray-50 hover:bg-gray-100/80 rounded-lg border border-gray-200 text-xs"
                >
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cat.label}
                      onChange={(e) => {
                        const updated = [...categoriesList];
                        updated[idx].label = e.target.value;
                        onUpdateFooter({ categoriesList: updated });
                      }}
                      className="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-medium"
                      placeholder="মেনু নাম"
                    />
                    <input
                      type="text"
                      value={cat.categoryName}
                      onChange={(e) => {
                        const updated = [...categoriesList];
                        updated[idx].categoryName = e.target.value;
                        onUpdateFooter({ categoriesList: updated });
                      }}
                      className="px-2 py-1 bg-white border border-gray-200 rounded text-xs text-gray-600"
                      placeholder="Category filter value"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveCategoryItem(idx)}
                    className="text-gray-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 cursor-pointer"
                    title="Remove item"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Add New Category Form */}
          <div className="pt-3 border-t border-gray-100 bg-blue-50/50 p-3 rounded-lg border border-blue-100">
            <span className="text-[11px] font-bold text-blue-900 block mb-2">
              + নতুন ক্যাটাগরি লিংক যুক্ত করুন
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
              <input
                type="text"
                value={newCatLabel}
                onChange={(e) => setNewCatLabel(e.target.value)}
                placeholder="লেবেল (যেমন: প্রিমিয়াম হেডফোন)"
                className="px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg text-xs outline-none"
              />
              <input
                type="text"
                value={newCatValue}
                onChange={(e) => setNewCatValue(e.target.value)}
                placeholder="প্রোডাক্ট ক্যাটাগরি নাম (e.g. Earbuds & Audio)"
                className="px-2.5 py-1.5 bg-white border border-blue-200 rounded-lg text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleAddCategoryItem}
              disabled={!newCatLabel.trim()}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>তালিকায় যুক্ত করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: CUSTOMER CARE & POLICIES (COLUMN 3) */}
      {activeTab === 'customerCare' && (
        <div className="space-y-4 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between pb-2 border-b border-gray-100 text-xs font-bold text-gray-800">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-[10px]">৩</span>
              <span>কলাম ৩: গ্রাহক সেবা, পলিসি ও ট্র্যাকিং</span>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-gray-700 block mb-1">
              কলাম শিরোনাম (Header Title)
            </label>
            <input
              type="text"
              value={footerConfig.customerCareTitle || 'গ্রাহক সেবা ও পলিসি'}
              onChange={(e) => onUpdateFooter({ customerCareTitle: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
            />
          </div>

          {/* Current Care Items */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-700 block">
              বিদ্যমান গ্রাহক সেবা ও পলিসি লিস্ট ({customerCareItems.length})
            </label>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {customerCareItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 p-2 bg-gray-50 hover:bg-gray-100/80 rounded-lg border border-gray-200 text-xs"
                >
                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) => {
                      const updated = [...customerCareItems];
                      updated[idx].label = e.target.value;
                      onUpdateFooter({ customerCareItems: updated });
                    }}
                    className="flex-1 px-2 py-1 bg-white border border-gray-200 rounded text-xs font-medium"
                  />
                  <select
                    value={item.iconType}
                    onChange={(e) => {
                      const updated = [...customerCareItems];
                      updated[idx].iconType = e.target.value as any;
                      onUpdateFooter({ customerCareItems: updated });
                    }}
                    className="px-2 py-1 bg-white border border-gray-200 rounded text-[11px]"
                  >
                    <option value="truck">আইকন: Truck</option>
                    <option value="refresh">আইকন: Return</option>
                    <option value="shield">আইকন: Warranty</option>
                    <option value="clock">আইকন: Delivery Time</option>
                    <option value="link">আইকন: External Link</option>
                    <option value="phone">আইকন: Phone</option>
                  </select>
                  <select
                    value={item.actionType || 'none'}
                    onChange={(e) => {
                      const updated = [...customerCareItems];
                      updated[idx].actionType = e.target.value as any;
                      onUpdateFooter({ customerCareItems: updated });
                    }}
                    className="px-2 py-1 bg-white border border-gray-200 rounded text-[11px]"
                  >
                    <option value="none">Action: None</option>
                    <option value="track">Action: Open Tracking Modal</option>
                    <option value="admin">Action: Open Admin Login</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleRemoveCareItem(idx)}
                    className="text-gray-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Add New Care Item */}
          <div className="pt-3 border-t border-gray-100 bg-amber-50/50 p-3 rounded-lg border border-amber-100">
            <span className="text-[11px] font-bold text-amber-900 block mb-2">
              + নতুন পলিসি বা লিংক যুক্ত করুন
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
              <input
                type="text"
                value={newCareLabel}
                onChange={(e) => setNewCareLabel(e.target.value)}
                placeholder="যেমন: ২৪ ঘণ্টা কাস্টমার সাপোর্ট"
                className="px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs outline-none col-span-1 sm:col-span-1"
              />
              <select
                value={newCareIcon}
                onChange={(e) => setNewCareIcon(e.target.value as any)}
                className="px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs outline-none"
              >
                <option value="truck">আইকন: Truck</option>
                <option value="refresh">আইকন: Return</option>
                <option value="shield">আইকন: Warranty</option>
                <option value="clock">আইকন: Delivery Time</option>
                <option value="link">আইকন: Link</option>
                <option value="phone">আইকন: Phone</option>
              </select>
              <select
                value={newCareAction}
                onChange={(e) => setNewCareAction(e.target.value as any)}
                className="px-2.5 py-1.5 bg-white border border-amber-200 rounded-lg text-xs outline-none"
              >
                <option value="none">ক্লিক অ্যাকশন: সাধারণ লেখা</option>
                <option value="track">ক্লিক অ্যাকশন: লাইভ ট্র্যাকিং পপআপ</option>
                <option value="admin">ক্লিক অ্যাকশন: এডমিন প্যানেল লগইন</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleAddCareItem}
              disabled={!newCareLabel.trim()}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>লিস্টে যুক্ত করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: PAYMENTS & COURIERS (COLUMN 4) */}
      {activeTab === 'payments' && (
        <div className="space-y-4 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
          <div className="flex items-center justify-between pb-2 border-b border-gray-100 text-xs font-bold text-gray-800">
            <div className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-[10px]">৪</span>
              <span>কলাম ৪: পেমেন্ট মাধ্যমসমূহ ও ডেলিভারি পার্টনার</span>
            </div>
          </div>

          {/* Payments Section */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  পেমেন্ট সেকশন শিরোনাম
                </label>
                <input
                  type="text"
                  value={footerConfig.paymentTitle || 'পেমেন্ট মাধ্যমসমূহ'}
                  onChange={(e) => onUpdateFooter({ paymentTitle: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-700 block mb-1">
                  ডেলিভারি পার্টনার শিরোনাম
                </label>
                <input
                  type="text"
                  value={footerConfig.courierTitle || 'ডেলিভারি পার্টনার'}
                  onChange={(e) => onUpdateFooter({ courierTitle: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <label className="text-[11px] font-bold text-gray-700 block pt-1">
              পেমেন্ট মাধ্যম ব্যাজসমূহ ({paymentMethods.length})
            </label>
            <div className="flex flex-wrap gap-2 p-2.5 bg-gray-50 rounded-lg border border-gray-200">
              {paymentMethods.map((pm, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 bg-white border border-gray-300 rounded-md text-xs font-bold text-gray-800 flex items-center gap-2 shadow-2xs"
                >
                  <span className={`w-2 h-2 rounded-full ${
                    pm.colorScheme === 'pink' ? 'bg-pink-500' :
                    pm.colorScheme === 'orange' ? 'bg-orange-500' :
                    pm.colorScheme === 'purple' ? 'bg-purple-500' :
                    pm.colorScheme === 'blue' ? 'bg-blue-500' : 'bg-emerald-500'
                  }`} />
                  <span>{pm.name}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePayment(idx)}
                    className="text-gray-400 hover:text-rose-600 ml-1 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            {/* Quick Add Payment */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newPaymentName}
                onChange={(e) => setNewPaymentName(e.target.value)}
                placeholder="নতুন পেমেন্ট মাধ্যম (e.g. Upay, City Bank)"
                className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none"
              />
              <select
                value={newPaymentColor}
                onChange={(e) => setNewPaymentColor(e.target.value)}
                className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none"
              >
                <option value="emerald">কালার: Emerald (Green)</option>
                <option value="pink">কালার: Pink (bKash style)</option>
                <option value="orange">কালার: Orange (Nagad style)</option>
                <option value="purple">কালার: Purple (Rocket style)</option>
                <option value="blue">কালার: Blue (Card style)</option>
              </select>
              <button
                type="button"
                onClick={handleAddPayment}
                disabled={!newPaymentName.trim()}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>যুক্ত করুন</span>
              </button>
            </div>
          </div>

          {/* Couriers Section */}
          <div className="pt-3 border-t border-gray-100 space-y-2">
            <label className="text-[11px] font-bold text-gray-700 block">
              ডেলিভারি পার্টনার কুরিয়ার তালিকা ({couriersList.length})
            </label>
            <div className="flex flex-wrap gap-2 p-2.5 bg-gray-50 rounded-lg border border-gray-200">
              {couriersList.map((c, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 bg-white border border-gray-300 rounded-md text-xs text-gray-800 flex items-center gap-2 shadow-2xs"
                >
                  <span>• {c}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCourier(idx)}
                    className="text-gray-400 hover:text-rose-600 ml-1 cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            {/* Quick Add Courier */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCourierName}
                onChange={(e) => setNewCourierName(e.target.value)}
                placeholder="নতুন কুরিয়ার (e.g. Paperfly, eCourier)"
                className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleAddCourier}
                disabled={!newCourierName.trim()}
                className="px-3 py-1.5 bg-gray-800 hover:bg-black text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>যুক্ত করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: COPYRIGHT & LEGAL LINKS (BOTTOM BAR) */}
      {activeTab === 'legal' && (
        <div className="space-y-4 bg-white p-4 rounded-xl border border-gray-200 shadow-2xs">
          <div className="flex items-center gap-2 pb-2 border-b border-gray-100 text-xs font-bold text-gray-800">
            <span className="w-5 h-5 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-[10px]">৫</span>
            <span>ফুটারের নিচের বার: কপিরাইট টেক্সট ও পলিসি লিংক</span>
          </div>

          <div>
            <label className="text-[11px] font-bold text-gray-700 block mb-1">
              কপিরাইট ও ট্রেড লাইসেন্স টেক্সট
            </label>
            <input
              type="text"
              value={copyrightText}
              onChange={(e) => onUpdateFooter({ copyrightText: e.target.value })}
              placeholder="© 2026 BanglaXpress Inc. All Rights Reserved."
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:border-emerald-600"
            />
          </div>

          {/* Legal Links */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-gray-700 block">
              নিচের পলিসি লিংকসমূহ ({legalLinks.length})
            </label>
            <div className="space-y-1.5">
              {legalLinks.map((link, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 p-2 bg-gray-50 rounded-lg border border-gray-200 text-xs"
                >
                  <input
                    type="text"
                    value={link.label}
                    onChange={(e) => {
                      const updated = [...legalLinks];
                      updated[idx].label = e.target.value;
                      onUpdateFooter({ legalLinks: updated });
                    }}
                    placeholder="লিংক নাম (যেমন: প্রাইভেসি পলিসি)"
                    className="flex-1 px-2 py-1 bg-white border border-gray-200 rounded text-xs font-medium"
                  />
                  <input
                    type="text"
                    value={link.url || '#'}
                    onChange={(e) => {
                      const updated = [...legalLinks];
                      updated[idx].url = e.target.value;
                      onUpdateFooter({ legalLinks: updated });
                    }}
                    placeholder="URL (e.g. /privacy)"
                    className="w-44 px-2 py-1 bg-white border border-gray-200 rounded text-xs text-gray-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveLegal(idx)}
                    className="text-gray-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Quick Add Legal */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newLegalLabel}
                onChange={(e) => setNewLegalLabel(e.target.value)}
                placeholder="নতুন লিংকের নাম (e.g. ডিসক্লেইমার)"
                className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none"
              />
              <input
                type="text"
                value={newLegalUrl}
                onChange={(e) => setNewLegalUrl(e.target.value)}
                placeholder="URL (optional)"
                className="w-32 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleAddLegal}
                disabled={!newLegalLabel.trim()}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>যুক্ত করুন</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Helper Alert */}
      <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2">
        <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold block">রিয়েল-টাইম লাইভ সিঙ্ক:</span>
          <span>
            এখানে যে পরিবর্তনই করবেন, তা সাথে সাথে মূল ওয়েবসাইটের ফুটারে লাইভ দেখাবে। উপরে ডানে "Save" বাটনে ক্লিক করলে তা স্থায়ীভাবে ব্রাউজার ও সিস্টেমে সংরক্ষিত থাকবে।
          </span>
        </div>
      </div>
    </div>
  );
};
