import React from 'react';
import {
  Zap,
  Phone,
  Mail,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Truck,
  Clock,
  RefreshCw,
  ExternalLink,
  CreditCard,
  ChevronRight,
  User
} from 'lucide-react';
import { STORE_SETTINGS } from '../data/storeConfig';
import { Category, ThemeConfig } from '../types';
import type { CmsPublicStorefrontPayload } from '../types/cms';
import { BanglaXpressLogo } from './BanglaXpressLogo';
import { SocialBrandIcon } from './SocialBrandIcon';
import {
  buildDefaultFooterSocialLinks,
  getVisibleFooterSocialLinks
} from '../utils/footerSocialLinks';

interface FooterProps {
  categories?: Category[];
  onOpenTracking: () => void;
  onSelectCategory: (cat: string) => void;
  onOpenAdmin: () => void;
  footerConfig?: ThemeConfig['footer'];
  cmsPublic?: CmsPublicStorefrontPayload | null;
  onNavigateCmsPath?: (path: string) => void;
  lang?: 'en' | 'bn';
}

export const Footer: React.FC<FooterProps> = ({
  categories = [],
  onOpenTracking,
  onSelectCategory,
  onOpenAdmin,
  footerConfig,
  cmsPublic,
  onNavigateCmsPath,
  lang = 'bn'
}) => {
  const cmsSupport = cmsPublic?.support;
  const brandName = footerConfig?.brandName || 'BanglaXpress';
  const brandSuffix = footerConfig?.brandSuffix !== undefined ? footerConfig.brandSuffix : '.store';
  const helpline =
    cmsSupport?.phone ||
    (footerConfig?.helpline && footerConfig.helpline !== '09678-123456'
      ? footerConfig.helpline
      : STORE_SETTINGS.phone);
  const whatsapp =
    cmsSupport?.whatsapp ||
    (footerConfig?.whatsapp && footerConfig.whatsapp !== '+8801700123456'
      ? footerConfig.whatsapp
      : STORE_SETTINGS.whatsapp);
  const email = cmsSupport?.email || footerConfig?.email || STORE_SETTINGS.email;
  const safeFooterAddress =
    footerConfig?.address && !footerConfig.address.includes('Level 4, House 12, Road 7, Dhanmondi')
      ? footerConfig.address
      : undefined;
  const address =
    (lang === 'en' ? cmsSupport?.addressEn : cmsSupport?.addressBn || cmsSupport?.addressEn) ||
    safeFooterAddress ||
    STORE_SETTINGS.address;
  const aboutText =
    footerConfig?.aboutText ||
    (lang === 'en'
      ? 'BanglaXpress is one of Bangladesh’s leading trusted gadget & lifestyle online stores. We guarantee 100% original products, fastest nationwide home delivery, and reliable cash on delivery.'
      : 'BanglaXpress বাংলাদেশের অন্যতম নির্ভরযোগ্য গ্যাজেট ও লাইফস্টাইল অনলাইন স্টোর। আমরা শতভাগ অরিজিনাল পণ্য, দ্রুততম হোম ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা নিশ্চিত করি।');
  const rawCopyright = footerConfig?.copyrightText;
  const copyright =
    rawCopyright && !rawCopyright.includes('Aurora Modern')
      ? rawCopyright
      : '© 2026 BanglaXpress Inc. All Rights Reserved. Powered by BanglaXpress IT.';

  const categoriesTitle =
    footerConfig?.categoriesTitle || (lang === 'en' ? 'Popular Categories' : 'জনপ্রিয় ক্যাটাগরি');
  const activeCategoryNames = new Set(categories.map((c) => c.name.toLowerCase()));
  const filteredConfigCats = (footerConfig?.categoriesList || []).filter((item) =>
    activeCategoryNames.has((item.categoryName || '').toLowerCase())
  );
  const categoriesList =
    filteredConfigCats.length > 0
      ? filteredConfigCats
      : categories.slice(0, 6).map((c) => ({
          label: lang === 'en' ? c.name : c.banglaName || c.name,
          categoryName: c.name
        }));

  const customerCareTitle =
    footerConfig?.customerCareTitle || (lang === 'en' ? 'Customer Care & Policies' : 'গ্রাহক সেবা ও পলিসি');

  const cmsSupportAndPolicyLinks = (cmsPublic?.navigationLinks || [])
    .filter(
      (l) =>
        l.active &&
        (l.menuLocation === 'footer_support' || l.menuLocation === 'footer_policies')
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const rawCustomerCareItems =
    footerConfig?.customerCareItems && footerConfig.customerCareItems.length > 0
      ? footerConfig.customerCareItems
      : lang === 'en'
      ? [
          { label: 'Live Order Tracking', iconType: 'truck' as const, actionType: 'track' as const },
          { label: '7 Days Return & Replacement Policy', iconType: 'refresh' as const, actionType: 'none' as const },
          { label: 'Warranty Claim Instructions', iconType: 'shield' as const, actionType: 'none' as const },
          { label: 'Delivery Schedule (Dhaka 24h, Nationwide 48-72h)', iconType: 'clock' as const, actionType: 'none' as const },
          { label: 'Shop Admin Panel', iconType: 'user' as const, actionType: 'admin' as const }
        ]
      : [
          { label: 'লাইভ অর্ডার ট্র্যাকিং (Track Order)', iconType: 'truck' as const, actionType: 'track' as const },
          { label: '৭ দিনের রিটার্ন ও রিপ্লেসমেন্ট পলিসি', iconType: 'refresh' as const, actionType: 'none' as const },
          { label: 'ওয়ারেন্টি দাবি করার নিয়মাবলী', iconType: 'shield' as const, actionType: 'none' as const },
          { label: 'ডেলিভারি সময়সূচী (ঢাকা ২৪h, সারাদেশে ৪৮-৭২h)', iconType: 'clock' as const, actionType: 'none' as const },
          { label: 'Shop Admin Panel', iconType: 'user' as const, actionType: 'admin' as const }
        ];

  // Remove old Laravel Merchant, and ensure Shop Admin Panel is positioned cleanly
  const filteredItems = rawCustomerCareItems.filter(
    (item) => !item.label?.toLowerCase().includes('laravel merchant')
  );

  const hasShopAdmin = filteredItems.some(
    (item) => item.actionType === 'admin' || item.label?.toLowerCase().includes('shop admin')
  );

  const customerCareItems = hasShopAdmin
    ? filteredItems
    : [
        ...filteredItems,
        {
          label: 'Shop Admin Panel',
          iconType: 'user' as const,
          actionType: 'admin' as const
        }
      ];

  const paymentTitle =
    footerConfig?.paymentTitle || (lang === 'en' ? 'Accepted Payment Methods' : 'পেমেন্ট মাধ্যমসমূহ');
  const paymentMethods =
    footerConfig?.paymentMethods && footerConfig.paymentMethods.length > 0
      ? footerConfig.paymentMethods
      : [
          { name: 'Cash on Delivery', colorScheme: 'emerald' },
          { name: 'bKash বিকাশ', colorScheme: 'pink' },
          { name: 'Nagad নগদ', colorScheme: 'orange' },
          { name: 'Rocket রকেট', colorScheme: 'purple' },
          { name: 'Visa / Master', colorScheme: 'blue' }
        ];

  const courierTitle =
    footerConfig?.courierTitle || (lang === 'en' ? 'Delivery Partners' : 'ডেলিভারি পার্টনার');

  const rawCouriersList =
    footerConfig?.couriersList && footerConfig.couriersList.length > 0
      ? footerConfig.couriersList
      : ['Steadfast Courier', 'Pathao Courier', 'RedX Express', 'Carry Bee'];

  // Ensure Carry Bee is included after RedX Express
  const couriersList = rawCouriersList.includes('Carry Bee')
    ? rawCouriersList
    : [...rawCouriersList, 'Carry Bee'];

  const legalLinks =
    cmsSupportAndPolicyLinks.filter((l) => l.menuLocation === 'footer_policies').length > 0
      ? cmsSupportAndPolicyLinks
          .filter((l) => {
            if (l.menuLocation !== 'footer_policies') return false;
            const lbl = l.labelEn.trim().toLowerCase();
            return lbl !== 'terms of service' && l.labelBn.trim() !== 'ব্যবহারের শর্তাবলী';
          })
          .map((l) => ({
            label: lang === 'en' ? l.labelEn : l.labelBn || l.labelEn,
            url: l.url,
            openInNewTab: l.openInNewTab
          }))
      : footerConfig?.legalLinks && footerConfig.legalLinks.length > 0
      ? footerConfig.legalLinks.map((l) => ({ ...l, openInNewTab: false }))
      : lang === 'en'
      ? [
          { label: 'Privacy Policy', url: '/privacy-policy', openInNewTab: false },
          { label: 'Return & Refund Policy', url: '/return-policy', openInNewTab: false }
        ]
      : [
          { label: 'প্রাইভেসি পলিসি', url: '/privacy-policy', openInNewTab: false },
          { label: 'রিটার্ন পলিসি', url: '/return-policy', openInNewTab: false }
        ];

  const effectiveSocialLinks = Array.isArray(footerConfig?.socialLinks)
    ? footerConfig.socialLinks
    : buildDefaultFooterSocialLinks(cmsSupport);
  const visibleSocialLinks = getVisibleFooterSocialLinks(effectiveSocialLinks);

  // Helper for Payment Badge Colors
  const getBadgeColorClass = (color: string) => {
    switch (color) {
      case 'pink':
        return 'bg-pink-950/60 border-pink-700/50 text-pink-300';
      case 'orange':
        return 'bg-orange-950/60 border-orange-700/50 text-orange-300';
      case 'purple':
        return 'bg-purple-950/60 border-purple-700/50 text-purple-300';
      case 'blue':
        return 'bg-blue-950/60 border-blue-700/50 text-blue-300';
      case 'emerald':
      case 'green':
        return 'bg-emerald-950/60 border-emerald-700/50 text-emerald-400';
      case 'amber':
      case 'yellow':
        return 'bg-amber-950/60 border-amber-700/50 text-amber-300';
      default:
        return 'bg-slate-800 border-slate-700 text-slate-300';
    }
  };

  // Helper for Icon Rendering
  const renderItemIcon = (iconType: string) => {
    switch (iconType) {
      case 'truck':
        return <Truck className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
      case 'refresh':
        return <RefreshCw className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'shield':
        return <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case 'clock':
        return <Clock className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
      case 'phone':
        return <Phone className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case 'user':
      case 'admin':
        return <User className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      default:
        return <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
  };

  return (
    <footer className="bg-slate-900 text-slate-400 pt-12 pb-8 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Main Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-slate-800">
          
          {/* Col 1: Brand & Bio (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            {/* Store Official Logo */}
            <div className="flex items-center">
              {footerConfig?.logoUrl ? (
                <div
                  className="cursor-pointer inline-flex items-center hover:opacity-95 transition-opacity"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                >
                  <img
                    src={footerConfig.logoUrl}
                    alt={brandName}
                    className="h-10 sm:h-12 w-auto object-contain max-w-[220px]"
                  />
                </div>
              ) : footerConfig?.logoStyle === 'transparent' ? (
                <div
                  className="cursor-pointer select-none inline-flex items-center hover:opacity-95 transition-opacity"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                >
                  <BanglaXpressLogo variant="horizontal" theme="dark" showTagline={true} />
                </div>
              ) : (
                <div
                  className="cursor-pointer select-none inline-flex items-center bg-white px-3.5 py-1.5 rounded-xl shadow-xs border border-white/20 hover:opacity-95 transition-all"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                >
                  <BanglaXpressLogo variant="horizontal" size="sm" showTagline={true} />
                </div>
              )}
            </div>

            {/* Custom Brand Name if changed from default */}
            {brandName && brandName !== 'BanglaXpress' && !footerConfig?.logoUrl && (
              <div className="text-xl font-black text-white tracking-tight font-sans">
                {brandName}
                {brandSuffix && (
                  <span className="ml-1 text-xs font-mono font-normal text-rose-400">{brandSuffix}</span>
                )}
              </div>
            )}

            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm">
              {aboutText}
            </p>

            <div className="space-y-2 text-xs pt-1">
              {helpline && (
                <div className="flex items-center gap-2 text-slate-300">
                  <Phone className="w-4 h-4 text-rose-500 shrink-0" />
                  <span className="font-bold text-white">হটলাইন: {helpline}</span>
                </div>
              )}
              {whatsapp && (
                <div className="flex items-center gap-2 text-slate-300">
                  <MessageCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>WhatsApp: {whatsapp}</span>
                </div>
              )}
              {email && (
                <div className="flex items-center gap-2 text-slate-300">
                  <Mail className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{email}</span>
                </div>
              )}
              {address && (
                <div className="flex items-start gap-2 text-slate-400">
                  <MapPin className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  <span>{address}</span>
                </div>
              )}
            </div>

            {visibleSocialLinks.length > 0 && (
              <div
                className="pt-2 flex flex-wrap items-center gap-3"
                role="navigation"
                aria-label="Social Media Links"
              >
                {visibleSocialLinks.map((social) => (
                  <a
                    key={social.id}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Follow BanglaXpress on ${social.platform}`}
                    title={social.platform}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg transition-all duration-200 ease-out hover:scale-110 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80"
                  >
                    <SocialBrandIcon icon={social.icon} size={30} />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Col 2: Categories (3 cols) */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              {categoriesTitle}
            </h4>
            <ul className="space-y-2 text-xs">
              {categoriesList.map((item, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(item.categoryName)}
                    className="hover:text-rose-400 transition-colors text-left flex items-center gap-1 group"
                  >
                    <ChevronRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-rose-400 -ml-4 group-hover:ml-0" />
                    <span>{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Customer Care & Quick Links (3 cols) */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              {customerCareTitle}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={onOpenTracking}
                  className="hover:text-rose-400 transition-colors flex items-center gap-1.5 text-left cursor-pointer"
                >
                  {renderItemIcon('truck')}
                  <span>
                    {lang === 'en' ? 'Live Order Tracking' : 'লাইভ অর্ডার ট্র্যাকিং (Track Order)'}
                  </span>
                </button>
              </li>

              {cmsSupportAndPolicyLinks.length > 0
                ? cmsSupportAndPolicyLinks.map((lnk) => (
                      <li key={lnk.id}>
                        <a
                          href={lnk.url}
                          target={lnk.openInNewTab ? '_blank' : undefined}
                          rel={lnk.openInNewTab ? 'noreferrer' : undefined}
                          onClick={(e) => {
                            if (lnk.linkType === 'internal' && onNavigateCmsPath && !lnk.openInNewTab) {
                              e.preventDefault();
                              onNavigateCmsPath(lnk.url);
                            }
                          }}
                          className="hover:text-rose-400 transition-colors flex items-center gap-1.5 text-left cursor-pointer"
                        >
                          {renderItemIcon(
                            lnk.url.includes('return')
                              ? 'refresh'
                              : lnk.url.includes('delivery')
                              ? 'clock'
                              : lnk.url.includes('privacy') || lnk.url.includes('terms')
                              ? 'shield'
                              : 'external'
                          )}
                          <span>{lang === 'en' ? lnk.labelEn : lnk.labelBn || lnk.labelEn}</span>
                        </a>
                      </li>
                    ))
                : customerCareItems
                    .filter((item) => item.actionType !== 'track' && item.actionType !== 'admin')
                    .map((item, idx) => (
                      <li key={idx} className="flex items-center gap-1.5">
                        {renderItemIcon(item.iconType)}
                        <span>{item.label}</span>
                      </li>
                    ))}

              <li>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="hover:text-rose-400 transition-colors flex items-center gap-1.5 text-left cursor-pointer group"
                  title="Shop Admin Panel"
                >
                  {renderItemIcon('user')}
                  <span className="group-hover:underline">Shop Admin Panel</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Col 4: Payment Methods & Couriers (2 cols) */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              {paymentTitle}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {paymentMethods.map((pm, idx) => (
                <span
                  key={idx}
                  className={`px-2 py-1 border rounded text-[11px] font-bold ${getBadgeColorClass(
                    pm.colorScheme
                  )}`}
                >
                  {pm.name}
                </span>
              ))}
            </div>

            <h4 className="text-xs font-bold uppercase tracking-wider text-white pt-2">
              {courierTitle}
            </h4>
            <div className="text-[11px] space-y-1 text-slate-400">
              {couriersList.map((c, idx) => (
                <p key={idx}>• {c}</p>
              ))}
            </div>
          </div>

        </div>

        {/* Copyright & Trade License */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>
            {copyright}
          </p>
          <div className="flex items-center gap-3 flex-wrap text-[11px]">
            {legalLinks.map((link, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && <span>•</span>}
                <a
                  href={link.url || '#'}
                  target={link.openInNewTab ? '_blank' : undefined}
                  rel={link.openInNewTab ? 'noreferrer' : undefined}
                  onClick={(e) => {
                    if (!link.url || link.url === '#') {
                      e.preventDefault();
                    } else if (
                      onNavigateCmsPath &&
                      link.url.startsWith('/') &&
                      !link.openInNewTab
                    ) {
                      e.preventDefault();
                      onNavigateCmsPath(link.url);
                    }
                  }}
                  className="hover:text-slate-300 transition-colors"
                >
                  {link.label}
                </a>
              </React.Fragment>
            ))}
          </div>
        </div>

      </div>
    </footer>
  );
};

