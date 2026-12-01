import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import type {
  CmsActivityLog,
  CmsAdminBootstrapPayload,
  CmsDatabaseState,
  CmsHeroBanner,
  CmsLinkValidationIssue,
  CmsMediaAsset,
  CmsMediaFolder,
  CmsMediaFolderRecord,
  CmsMediaUsageItem,
  CmsNavigationLink,
  CmsPageRecord,
  CmsPageSeoAnalysis,
  CmsPageStatus,
  CmsPageTemplate,
  CmsPromotionItem,
  CmsPublicStorefrontPayload,
  CmsRoleCapabilities,
  CmsRoleId,
  CmsSummaryStats
} from '../src/types/cms.ts';
import type { Product } from '../src/types.ts';
import type { SeoMarketingState } from './seoMarketingService.ts';
import {
  CONTACT_RECIPIENT_EMAIL,
  CONTACT_WEBSITE_URL,
  getEmailTransportStatus
} from './contactEmailService.ts';

const CMS_MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const CMS_UPLOADS_DIR = (() => {
  const candidates = [
    process.cwd(),
    CMS_MODULE_DIR,
    path.resolve(CMS_MODULE_DIR, '..')
  ];
  for (const base of candidates) {
    if (
      fs.existsSync(path.join(base, '.data', 'banglaxpress-dropship-db.json')) ||
      fs.existsSync(path.join(base, '.data', 'cms-uploads')) ||
      fs.existsSync(path.join(base, 'package.json'))
    ) {
      return path.join(base, '.data', 'cms-uploads');
    }
  }
  return path.resolve(process.cwd(), '.data', 'cms-uploads');
})();
const SITE_ORIGIN = 'https://banglaxpress.store';

export const DEFAULT_SYSTEM_MEDIA_FOLDERS: readonly string[] = [
  'Product Images',
  'Category Images',
  'Hero Banners',
  'Promotional Images',
  'Blog Images',
  'Policy Documents',
  'General Website Media'
];

export function normalizeMediaFolderSlug(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function createDefaultMediaFolders(now = new Date().toISOString()): CmsMediaFolderRecord[] {
  return DEFAULT_SYSTEM_MEDIA_FOLDERS.map((name) => {
    const slug = normalizeMediaFolderSlug(name);
    return {
      id: `fld-${slug}`,
      name,
      slug,
      isSystem: true,
      createdAt: now,
      updatedAt: now
    };
  });
}

export function ensureCmsMediaFolders(cms: CmsDatabaseState): boolean {
  const now = new Date().toISOString();
  let changed = false;

  if (!Array.isArray(cms.mediaFolders)) {
    cms.mediaFolders = createDefaultMediaFolders(now);
    changed = true;
  }

  const existingBySlug = new Set(cms.mediaFolders.map((f) => normalizeMediaFolderSlug(f.name)));
  const existingByName = new Set(cms.mediaFolders.map((f) => f.name.trim().toLowerCase()));

  for (const sysName of DEFAULT_SYSTEM_MEDIA_FOLDERS) {
    const sysSlug = normalizeMediaFolderSlug(sysName);
    if (!existingByName.has(sysName.toLowerCase()) && !existingBySlug.has(sysSlug)) {
      cms.mediaFolders.push({
        id: `fld-${sysSlug}`,
        name: sysName,
        slug: sysSlug,
        isSystem: true,
        createdAt: now,
        updatedAt: now
      });
      existingBySlug.add(sysSlug);
      existingByName.add(sysName.toLowerCase());
      changed = true;
    } else {
      const found = cms.mediaFolders.find(
        (f) => f.name.trim().toLowerCase() === sysName.toLowerCase() || normalizeMediaFolderSlug(f.name) === sysSlug
      );
      if (found && !found.isSystem) {
        found.isSystem = true;
        changed = true;
      }
    }
  }

  if (Array.isArray(cms.mediaAssets)) {
    for (const asset of cms.mediaAssets) {
      const folderName = String(asset.folder || '').trim();
      if (!folderName) {
        asset.folder = 'General Website Media';
        changed = true;
        continue;
      }
      const lower = folderName.toLowerCase();
      const slug = normalizeMediaFolderSlug(folderName);
      if (!existingByName.has(lower) && !existingBySlug.has(slug)) {
        cms.mediaFolders.push({
          id: `fld-${slug || Date.now()}`,
          name: folderName,
          slug: slug || `folder-${Date.now()}`,
          isSystem: false,
          createdAt: now,
          updatedAt: now
        });
        existingByName.add(lower);
        existingBySlug.add(slug);
        changed = true;
      }
    }
  }

  return changed;
}

export const CMS_ROLES_LIST: CmsRoleCapabilities[] = [
  {
    role: 'super_admin',
    label: 'Super Admin',
    description: 'Full unrestricted access across all CMS modules, publishing, deletion, and settings.',
    canCreateDrafts: true,
    canEditPages: true,
    canPublishPages: true,
    canDeletePages: true,
    canManageNavigation: true,
    canManageMedia: true,
    canDeleteMedia: true,
    canManageBanners: true,
    canManagePromotions: true,
    canManageSupportAndSettings: true
  },
  {
    role: 'content_manager',
    label: 'Content Manager',
    description: 'Create, edit, publish, unpublish, schedule pages, SEO metadata, templates, and navigation.',
    canCreateDrafts: true,
    canEditPages: true,
    canPublishPages: true,
    canDeletePages: true,
    canManageNavigation: true,
    canManageMedia: true,
    canDeleteMedia: false,
    canManageBanners: false,
    canManagePromotions: false,
    canManageSupportAndSettings: true
  },
  {
    role: 'editor',
    label: 'Editor',
    description: 'Create and edit draft content only. Cannot directly publish or delete pages.',
    canCreateDrafts: true,
    canEditPages: true,
    canPublishPages: false,
    canDeletePages: false,
    canManageNavigation: false,
    canManageMedia: false,
    canDeleteMedia: false,
    canManageBanners: false,
    canManagePromotions: false,
    canManageSupportAndSettings: false
  },
  {
    role: 'media_manager',
    label: 'Media Manager',
    description: 'Upload, organize, optimize, rename, replace, and safely remove media files.',
    canCreateDrafts: false,
    canEditPages: false,
    canPublishPages: false,
    canDeletePages: false,
    canManageNavigation: false,
    canManageMedia: true,
    canDeleteMedia: true,
    canManageBanners: false,
    canManagePromotions: false,
    canManageSupportAndSettings: false
  },
  {
    role: 'marketing_manager',
    label: 'Marketing Manager',
    description: 'Manage Hero Banners, Promotional Content, campaign schedules, and announcement bars.',
    canCreateDrafts: false,
    canEditPages: false,
    canPublishPages: false,
    canDeletePages: false,
    canManageNavigation: true,
    canManageMedia: true,
    canDeleteMedia: false,
    canManageBanners: true,
    canManagePromotions: true,
    canManageSupportAndSettings: false
  }
];

export function resolveCmsRoleCapabilities(roleHeader?: string): CmsRoleCapabilities {
  const normalized = String(roleHeader || 'super_admin').trim().toLowerCase() as CmsRoleId;
  return CMS_ROLES_LIST.find((r) => r.role === normalized) || CMS_ROLES_LIST[0];
}

export function sanitizeCmsHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  let clean = rawHtml;
  // Remove dangerous tags & contents
  clean = clean.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '');
  clean = clean.replace(/<(object|embed|applet|form|base|meta|link)[\s\S]*?>[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/<(object|embed|applet|form|base|meta|link|input|textarea|button)[^>]*\/?>/gi, (m) => {
    // Allow styled CTA anchor buttons but block form buttons/inputs
    if (/^<button/i.test(m)) return m.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return '';
  });
  // Allow only safe YouTube/Vimeo embed iframes
  clean = clean.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (full, attrs) => {
    const srcMatch = String(attrs).match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const src = srcMatch ? srcMatch[1] : '';
    if (
      /^https:\/\/(www\.)?(youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/i.test(
        src
      )
    ) {
      return `<iframe src="${src}" class="w-full aspect-video rounded-xl border border-gray-200 my-4" allowfullscreen loading="lazy"></iframe>`;
    }
    return '';
  });
  // Strip all inline on* event handlers & javascript:/vbscript:/data:text/html URIs
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/\b(href|src|action)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"');
  return clean.trim();
}

export function sanitizeSvgContent(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  let clean = rawSvg;
  clean = clean.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '');
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/(xlink:href|href)\s*=\s*(["'])\s*(?:javascript|data:text\/html)[^"']*\2/gi, '');
  return clean.trim();
}

export function normalizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/[^a-z0-9/\-_]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/-+/g, '-')
    .replace(/\/$/, '');
  if (!cleaned) return `/page-${Date.now()}`;
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export const CMS_PAGE_TEMPLATES: CmsPageTemplate[] = [
  {
    id: 'about_us',
    name: 'About Us',
    category: 'Company',
    description: 'Brand story, mission, authenticity guarantee & nationwide delivery commitment.',
    defaultSlug: '/about-us',
    titleEn: 'About Us',
    titleBn: 'আমাদের সম্পর্কে',
    contentEn:
      '<h1>About BanglaXpress</h1><p>BanglaXpress is Bangladesh’s premier curated e-commerce destination for authentic electronics, smart gadgets, and lifestyle essentials with express home delivery.</p><h2>Why Shop With Us</h2><ul><li>100% Authentic &amp; Quality-Checked Gadgets</li><li>Fast Nationwide Cash on Delivery (All 64 Districts)</li><li>Dedicated 24/7 Customer Support in Dhaka</li></ul>',
    contentBn:
      '<h1>BanglaXpress সম্পর্কে জানুন</h1><p>BanglaXpress বাংলাদেশের অন্যতম নির্ভরযোগ্য গ্যাজেট ও লাইফস্টাইল অনলাইন স্টোর। আমরা শতভাগ অরিজিনাল পণ্য, দ্রুততম হোম ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা নিশ্চিত করি।</p><h2>আমাদের বিশেষত্ব</h2><ul><li>১০০% অরিজিনাল ও কোয়ালিটি চেক করা পণ্য</li><li>ঢাকা সহ সারাদেশে দ্রুততম ক্যাশ অন ডেলিভারি</li><li>৭ দিনের সহজ রিপ্লেসমেন্ট সুবিধা</li></ul>'
  },
  {
    id: 'contact_us',
    name: 'Contact Us',
    category: 'Customer Support',
    description: 'Customer hotline, WhatsApp, Dhaka office address, support hours & inquiry form.',
    defaultSlug: '/contact-us',
    titleEn: 'Contact Us',
    titleBn: 'যোগাযোগ করুন',
    contentEn:
      '<h1>Contact BanglaXpress Support</h1><p>Need help with an order, warranty claim, or bulk corporate inquiry? Reach our Dhaka support team anytime via hotline, WhatsApp, or email using the form below.</p>',
    contentBn:
      '<h1>BanglaXpress কাস্টমার সাপোর্টে যোগাযোগ করুন</h1><p>যেকোনো অর্ডার, ডেলিভারি আপডেট বা ওয়ারেন্টি সংক্রান্ত সহায়তার জন্য নিচের ফর্মটি পূরণ করুন অথবা সরাসরি আমাদের হটলাইন ও হোয়াটসঅ্যাপে যোগাযোগ করুন।</p>'
  },
  {
    id: 'return_policy',
    name: 'Return & Refund Policy',
    category: 'Policies',
    description: '7-day replacement eligibility, refund timelines & return inspection process.',
    defaultSlug: '/return-policy',
    titleEn: 'Return & Refund Policy',
    titleBn: 'রিটার্ন ও রিফান্ড পলিসি',
    contentEn:
      '<h1>Return &amp; Refund Policy</h1><p>We offer a 7-day hassle-free return and replacement guarantee if any product arrives damaged, defective, or different from described.</p><h2>Return Conditions</h2><ul><li>Product must be unused with original packaging and accessories.</li><li>Notify our support team within 7 days of delivery with order number.</li><li>Refunds via bKash/Nagad/Bank are processed within 3–5 business days after QC.</li></ul>',
    contentBn:
      '<h1>রিটার্ন ও রিফান্ড পলিসি</h1><p>পণ্য ডেলিভারি পাওয়ার পর যদি কোনো ত্রুটি থাকে, ক্ষতিগ্রস্ত হয় বা বর্ণনার সাথে না মিলে, তাহলে ৭ দিনের মধ্যে সহজ রিপ্লেসমেন্ট বা রিফান্ড পাবেন।</p>'
  },
  {
    id: 'privacy_policy',
    name: 'Privacy Policy',
    category: 'Policies',
    description: 'Customer data collection, encryption, cookie usage & privacy rights.',
    defaultSlug: '/privacy-policy',
    titleEn: 'Privacy Policy',
    titleBn: 'গোপনীয়তা নীতি',
    contentEn:
      '<h1>Privacy Policy</h1><p>Your privacy is paramount. Customer phone numbers, addresses, and transaction histories are strictly encrypted and never shared with unauthorized third parties.</p>',
    contentBn:
      '<h1>গোপনীয়তা নীতি (Privacy Policy)</h1><p>আপনার ব্যক্তিগত তথ্য, মোবাইল নম্বর ও ঠিকানা সম্পূর্ণ নিরাপদ ও এনক্রিপ্টেড রাখা হয় এবং শুধুমাত্র অর্ডার ডেলিভারি ও কাস্টমার সাপোর্টের কাজে ব্যবহৃত হয়।</p>'
  },
  {
    id: 'terms',
    name: 'Terms & Conditions',
    category: 'Policies',
    description: 'Terms of service, pricing in BDT, order confirmation & warranty rules.',
    defaultSlug: '/terms',
    titleEn: 'Terms & Conditions',
    titleBn: 'শর্তাবলী',
    contentEn:
      '<h1>Terms &amp; Conditions</h1><p>All orders placed through BanglaXpress are governed by our standard terms of service. Prices include all applicable taxes in BDT.</p>',
    contentBn:
      '<h1>ব্যবহারের শর্তাবলী</h1><p>BanglaXpress ওয়েবসাইট থেকে করা সকল অর্ডার আমাদের স্ট্যান্ডার্ড শর্তাবলী দ্বারা পরিচালিত হয়। পণ্যের মূল্য বাংলাদেশি টাকায় (BDT) প্রদর্শিত।</p>'
  },
  {
    id: 'delivery_policy',
    name: 'Delivery & Shipping Policy',
    category: 'Policies',
    description: 'Dhaka 24–48h & nationwide 48–72h courier charges and COD timelines.',
    defaultSlug: '/delivery-guide',
    titleEn: 'Delivery & Shipping Guide',
    titleBn: 'ডেলিভারি তথ্য',
    contentEn:
      '<h1>Delivery &amp; Shipping Guide</h1><p>Inside Dhaka metro: 24-48 hours (৳60). Outside Dhaka: 48-72 hours (৳120) via Steadfast &amp; Pathao courier partner network.</p>',
    contentBn:
      '<h1>ডেলিভারি ও শিপিং গাইড</h1><p>ঢাকা সিটির ভেতরে ২৪–৪৮ ঘণ্টায় হোম ডেলিভারি (৳৬০) এবং ঢাকার বাইরে সারাদেশে ৪৮–৭২ ঘণ্টায় (৳১২০) স্টেডফাস্ট ও পাঠাও কুরিয়ারের মাধ্যমে ডেলিভারি করা হয়।</p>'
  },
  {
    id: 'faq',
    name: 'Frequently Asked Questions (FAQ)',
    category: 'Customer Support',
    description: 'Interactive accordion FAQ layout paired with Customer Support Q&A items.',
    defaultSlug: '/faq',
    titleEn: 'Frequently Asked Questions',
    titleBn: 'সচরাচর জিজ্ঞাসিত প্রশ্নাবলী',
    contentEn:
      '<h1>Frequently Asked Questions</h1><p>Find quick answers about Cash on Delivery, bKash/Nagad payments, courier tracking, and 7-day warranty support below.</p>',
    contentBn:
      '<h1>সচরাচর জিজ্ঞাসিত প্রশ্নাবলী (FAQ)</h1><p>ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট, অর্ডার ট্র্যাকিং এবং ৭ দিনের ওয়ারেন্টি সম্পর্কে সাধারণ প্রশ্নের উত্তর নিচে দেখুন।</p>'
  },
  {
    id: 'warranty',
    name: 'Warranty Information',
    category: 'Customer Support',
    description: 'Official brand warranty coverage, claim process & service center guide.',
    defaultSlug: '/warranty',
    titleEn: 'Warranty Information',
    titleBn: 'ওয়ারেন্টি তথ্য',
    contentEn:
      '<h1>Official Warranty Information</h1><p>Eligible smart gadgets carry 7 days instant replacement plus official brand service warranty. Keep your BanglaXpress invoice/order ID safe for fast verification.</p>',
    contentBn:
      '<h1>অফিশিয়াল ওয়ারেন্টি নীতিমালা</h1><p>নির্বাচিত সকল ইলেকট্রনিক্স পণ্যে ৭ দিনের রিপ্লেসমেন্ট ও অফিশিয়াল ওয়ারেন্টি সুবিধা রয়েছে। ওয়ারেন্টি দাবির জন্য আপনার অর্ডার আইডি সংরক্ষণ করুন।</p>'
  },
  {
    id: 'help_center',
    name: 'Help Center',
    category: 'Customer Support',
    description: 'Central knowledge hub linking ordering, tracking, returns, and support.',
    defaultSlug: '/help-center',
    titleEn: 'Help Center',
    titleBn: 'হেল্প সেন্টার',
    contentEn:
      '<h1>BanglaXpress Help Center</h1><p>Welcome to our self-service help center. Check your order status anytime or browse our delivery and return policies.</p>',
    contentBn:
      '<h1>BanglaXpress হেল্প সেন্টার</h1><p>অর্ডার ট্র্যাকিং, ডেলিভারি সময়সূচী ও রিটার্ন সংক্রান্ত যেকোনো তথ্যের জন্য আমাদের হেল্প সেন্টার দেখুন।</p>'
  },
  {
    id: 'custom_landing',
    name: 'Custom Landing Page',
    category: 'Campaigns',
    description: 'Blank promotional or seasonal campaign page with CTA button and rich blocks.',
    defaultSlug: '/special-campaign',
    titleEn: 'Special Campaign Offer',
    titleBn: 'স্পেশাল ক্যাম্পেইন অফার',
    contentEn:
      '<h1>Exclusive Flash Campaign</h1><p>Discover limited-time bundles with fast Cash on Delivery across Bangladesh.</p><p><a href="/" class="inline-block px-5 py-2.5 bg-rose-600 text-white rounded-lg font-bold">Shop Flash Deals</a></p>',
    contentBn:
      '<h1>স্পেশাল ক্যাম্পেইন অফার</h1><p>সীমিত সময়ের জন্য সেরা গ্যাজেট ও লাইফস্টাইল কালেকশনে দারুণ ছাড়!</p>'
  }
];

export function createDefaultCmsState(): CmsDatabaseState {
  const now = new Date().toISOString();

  const makePageSeo = (
    titleEn: string,
    titleBn: string,
    descEn: string,
    descBn: string,
    slug: string,
    kw: string
  ) => ({
    seoTitleEn: `${titleEn} | BanglaXpress Bangladesh`,
    seoTitleBn: `${titleBn} | BanglaXpress`,
    metaDescriptionEn: descEn.slice(0, 158),
    metaDescriptionBn: descBn.slice(0, 158),
    focusKeyword: kw,
    canonicalUrl: `${SITE_ORIGIN}${slug}`,
    robotsIndex: 'index' as const,
    robotsFollow: 'follow' as const,
    ogTitle: `${titleEn} — BanglaXpress`,
    ogDescription: descEn.slice(0, 158),
    ogImage: `${SITE_ORIGIN}/assets/aistudio/BanglaXpress_H1_d3ff8166.webp`,
    imageAltText: `${titleEn} — BanglaXpress Bangladesh`
  });

  // Preserve ALL 5 existing pages with exact original slugs, titles & copy preserved!
  const initialPages: CmsPageRecord[] = [
    {
      id: 'page-1',
      titleEn: 'About Us',
      titleBn: 'আমাদের সম্পর্কে',
      slug: '/about-us',
      descriptionEn:
        'BanglaXpress is Bangladesh’s premier curated e-commerce destination for authentic electronics, smart gadgets, and lifestyle essentials with express home delivery.',
      contentEn:
        '<h1>About Us</h1><p>BanglaXpress is Bangladesh’s premier curated e-commerce destination for authentic electronics, smart gadgets, and lifestyle essentials with express home delivery.</p><h2>Our Commitment</h2><ul><li>100% Authentic &amp; Quality-Verified Gadgets</li><li>Cash on Delivery Across All 64 Districts</li><li>Instant bKash, Nagad &amp; Mobile Payment Support</li></ul>',
      contentBn:
        '<h1>আমাদের সম্পর্কে (BanglaXpress)</h1><p>BanglaXpress বাংলাদেশের অন্যতম নির্ভরযোগ্য গ্যাজেট ও লাইফস্টাইল অনলাইন স্টোর। আমরা শতভাগ অরিজিনাল পণ্য, দ্রুততম হোম ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা নিশ্চিত করি।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'BanglaXpress Online Store Bangladesh',
      category: 'Company',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'about_us',
      seo: makePageSeo(
        'About Us',
        'আমাদের সম্পর্কে',
        'BanglaXpress is Bangladesh’s premier curated e-commerce destination for authentic electronics, smart gadgets, and lifestyle essentials with express home delivery.',
        'BanglaXpress বাংলাদেশের অন্যতম নির্ভরযোগ্য গ্যাজেট ও লাইফস্টাইল অনলাইন স্টোর।',
        '/about-us',
        'about banglaxpress bangladesh'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: true,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-2',
      titleEn: 'Return & Refund Policy',
      titleBn: 'রিটার্ন ও রিফান্ড পলিসি',
      slug: '/return-policy',
      descriptionEn:
        'We offer a 7-day hassle-free return and replacement guarantee if any product arrives damaged, defective, or different from described.',
      contentEn:
        '<h1>Return &amp; Refund Policy</h1><p>We offer a 7-day hassle-free return and replacement guarantee if any product arrives damaged, defective, or different from described.</p><h2>How Returns Work</h2><ol><li>Contact Customer Support within 7 days of receiving your order.</li><li>Share your Order ID and clear photos/video of the issue.</li><li>We arrange courier pickup or instant replacement dispatch.</li></ol>',
      contentBn:
        '<h1>রিটার্ন ও রিফান্ড পলিসি</h1><p>পণ্য ডেলিভারি পাওয়ার ৭ দিনের মধ্যে কোনো ত্রুটি বা অমিল দেখা দিলে ঝামেলাহীন রিপ্লেসমেন্ট অথবা রিফান্ড সুবিধা পাবেন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      featuredImageAlt: 'BanglaXpress 7 Days Return Policy',
      category: 'Policies',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'return_policy',
      seo: makePageSeo(
        'Return & Refund Policy',
        'রিটার্ন ও রিফান্ড পলিসি',
        'We offer a 7-day hassle-free return and replacement guarantee if any product arrives damaged, defective, or different from described.',
        'BanglaXpress ৭ দিনের সহজ রিটার্ন ও রিপ্লেসমেন্ট পলিসি।',
        '/return-policy',
        'banglaxpress return refund policy'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: true,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-3',
      titleEn: 'Terms & Conditions',
      titleBn: 'শর্তাবলী',
      slug: '/terms',
      descriptionEn:
        'All orders placed through BanglaXpress are governed by our standard terms of service. Prices include all applicable taxes in BDT.',
      contentEn:
        '<h1>Terms &amp; Conditions</h1><p>All orders placed through BanglaXpress are governed by our standard terms of service. Prices include all applicable taxes in BDT.</p><h2>Order Verification &amp; Fulfillment</h2><p>Every order is verified prior to courier handover. Delivery timelines depend on Dhaka metro and inter-district courier coverage.</p>',
      contentBn:
        '<h1>শর্তাবলী (Terms &amp; Conditions)</h1><p>BanglaXpress এর মাধ্যমে করা প্রতিটি অর্ডার আমাদের স্ট্যান্ডার্ড শর্তাবলী অনুসারে পরিচালিত হয়। সকল মূল্য বাংলাদেশি টাকায় (BDT) প্রদর্শিত।</p>',
      featuredImage: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      featuredImageAlt: 'BanglaXpress Terms & Conditions',
      category: 'Policies',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'terms',
      seo: makePageSeo(
        'Terms & Conditions',
        'শর্তাবলী',
        'All orders placed through BanglaXpress are governed by our standard terms of service. Prices include all applicable taxes in BDT.',
        'BanglaXpress ব্যবহারের শর্তাবলী ও অর্ডার নীতিমালা।',
        '/terms',
        'banglaxpress terms conditions'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: true,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-4',
      titleEn: 'Privacy Policy',
      titleBn: 'গোপনীয়তা নীতি',
      slug: '/privacy-policy',
      descriptionEn:
        'Your privacy is paramount. Customer phone numbers, addresses, and transaction histories are strictly encrypted and never shared.',
      contentEn:
        '<h1>Privacy Policy</h1><p>Your privacy is paramount. Customer phone numbers, addresses, and transaction histories are strictly encrypted and never shared.</p><h2>How We Protect Data</h2><p>All payment callbacks, customer phone numbers, and courier shipping details are encrypted and processed solely for order fulfillment and fraud prevention.</p>',
      contentBn:
        '<h1>গোপনীয়তা নীতি (Privacy Policy)</h1><p>আপনার ব্যক্তিগত তথ্য আমাদের কাছে সর্বোচ্চ গুরুত্বপূর্ণ। গ্রাহকের ফোন নম্বর, ঠিকানা ও অর্ডার তথ্য সম্পূর্ণ এনক্রিপ্টেড রাখা হয়।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'BanglaXpress Privacy Policy',
      category: 'Policies',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'privacy_policy',
      seo: makePageSeo(
        'Privacy Policy',
        'গোপনীয়তা নীতি',
        'Your privacy is paramount. Customer phone numbers, addresses, and transaction histories are strictly encrypted and never shared.',
        'BanglaXpress গ্রাহকদের তথ্যের গোপনীয়তা নীতিমালা।',
        '/privacy-policy',
        'banglaxpress privacy policy'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: true,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-5',
      titleEn: 'Delivery & Shipping Guide',
      titleBn: 'ডেলিভারি তথ্য',
      slug: '/delivery-guide',
      descriptionEn:
        'Inside Dhaka metro: 24-48 hours (৳60). Outside Dhaka: 48-72 hours (৳120) via Steadfast & Pathao courier partner network.',
      contentEn:
        '<h1>Delivery &amp; Shipping Guide</h1><p>Inside Dhaka metro: 24-48 hours (৳60). Outside Dhaka: 48-72 hours (৳120) via Steadfast &amp; Pathao courier partner network.</p><h2>Delivery Coverage</h2><ul><li>Inside Dhaka City: ৳60 (24–48 Hours)</li><li>Nationwide Outside Dhaka: ৳120 (48–72 Hours)</li><li>Trusted Couriers: Steadfast Courier, Pathao Courier, RedX Express, Carry Bee</li></ul>',
      contentBn:
        '<h1>ডেলিভারি ও শিপিং গাইড</h1><p>ঢাকা সিটির ভেতরে ২৪–৪৮ ঘণ্টায় ডেলিভারি (৳৬০) এবং ঢাকার বাইরে সারাদেশে ৪৮–৭২ ঘণ্টায় (৳১২০) স্টেডফাস্ট ও পাঠাও কুরিয়ারের মাধ্যমে পৌঁছে দেওয়া হয়।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      featuredImageAlt: 'BanglaXpress Nationwide Delivery',
      category: 'Policies',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'delivery_policy',
      seo: makePageSeo(
        'Delivery & Shipping Guide',
        'ডেলিভারি তথ্য',
        'Inside Dhaka metro: 24-48 hours (৳60). Outside Dhaka: 48-72 hours (৳120) via Steadfast & Pathao courier partner network.',
        'ঢাকায় ২৪-৪৮ ঘণ্টা ও সারাদেশে ৪৮-৭২ ঘণ্টায় ক্যাশ অন ডেলিভারি।',
        '/delivery-guide',
        'banglaxpress delivery shipping bangladesh'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: true,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-contact',
      titleEn: 'Contact Us',
      titleBn: 'যোগাযোগ করুন',
      slug: '/contact-us',
      descriptionEn:
        'Contact BanglaXpress customer care via phone, WhatsApp, email, or our live web inquiry form.',
      contentEn:
        '<h1>Contact Us</h1><p>Our customer support team is available Saturday–Thursday (9:00 AM – 10:00 PM) and ready to assist with orders, delivery tracking, and product questions.</p>',
      contentBn:
        '<h1>যোগাযোগ করুন</h1><p>আমাদের কাস্টমার সাপোর্ট টিমের সাথে ফোন, হোয়াটসঅ্যাপ বা নিচের কন্টাক্ট ফর্মের মাধ্যমে যোগাযোগ করুন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'Contact BanglaXpress Support',
      category: 'Customer Support',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'contact_us',
      seo: makePageSeo(
        'Contact Us',
        'যোগাযোগ করুন',
        'Reach BanglaXpress support via hotline, WhatsApp, or email for fast assistance.',
        'BanglaXpress কাস্টমার সাপোর্ট ও যোগাযোগের ঠিকানা।',
        '/contact-us',
        'contact banglaxpress dhaka'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: false,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    },
    {
      id: 'page-faq',
      titleEn: 'Frequently Asked Questions',
      titleBn: 'সচরাচর জিজ্ঞাসিত প্রশ্নাবলী',
      slug: '/faq',
      descriptionEn:
        'Frequently asked questions about ordering, Cash on Delivery, shipping charges, bKash/Nagad, and warranty.',
      contentEn:
        '<h1>Frequently Asked Questions</h1><p>Everything you need to know about shopping at BanglaXpress, Cash on Delivery across Bangladesh, and our 7-day replacement promise.</p>',
      contentBn:
        '<h1>সচরাচর জিজ্ঞাসিত প্রশ্নাবলী (FAQ)</h1><p>ক্যাশ অন ডেলিভারি, পেমেন্ট ও ওয়ারেন্টি সংক্রান্ত সাধারণ প্রশ্নগুলোর উত্তর জানুন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      featuredImageAlt: 'BanglaXpress FAQ',
      category: 'Customer Support',
      author: 'AdminBX',
      status: 'published',
      scheduledAt: null,
      templateId: 'faq',
      seo: makePageSeo(
        'Frequently Asked Questions',
        'সচরাচর জিজ্ঞাসিত প্রশ্নাবলী',
        'Answers to common customer questions about BanglaXpress orders, COD delivery, and returns.',
        'BanglaXpress অর্ডার ও ডেলিভারি সংক্রান্ত সাধারণ প্রশ্নোত্তর।',
        '/faq',
        'banglaxpress faq cash on delivery'
      ),
      versions: [],
      versionCounter: 1,
      isSystemPage: false,
      previousSlugs: [],
      createdAt: now,
      updatedAt: now,
      updatedBy: 'AdminBX'
    }
  ];

  // Snapshot initial versions cleanly for all initial pages
  initialPages.forEach((p) => {
    p.versions = [
      {
        id: `rev-${p.id}-v1`,
        pageId: p.id,
        version: 1,
        titleEn: p.titleEn,
        titleBn: p.titleBn,
        slug: p.slug,
        descriptionEn: p.descriptionEn,
        contentEn: p.contentEn,
        contentBn: p.contentBn,
        status: p.status,
        seo: { ...p.seo },
        editedBy: p.author,
        editedAt: now,
        summaryNote: 'Initial CMS baseline preserved from existing store page'
      }
    ];
  });

  const initialMedia: CmsMediaAsset[] = [
    {
      id: 'med-printer',
      name: 'BX-miniThermalBluetoothPrinter.png',
      url: 'https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?w=1254&auto=format&fit=crop&q=80',
      mimeType: 'image/png',
      sizeBytes: 1855979,
      sizeFormatted: '1.77 MB',
      dimensions: '1254 × 1254',
      folder: 'Product Images',
      altText: 'Mini Thermal Bluetooth Printer - Small Size, Big Possibilities - BanglaXpress',
      title: 'Mini Thermal Bluetooth Printer',
      description: 'Portable wireless thermal printer showcased in BanglaXpress catalog',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX',
      focalPoint: { x: 50, y: 50 }
    },
    {
      id: 'med-1',
      name: 'smartwatch-ultra-edition.jpg',
      url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800',
      mimeType: 'image/jpeg',
      sizeBytes: 350208,
      sizeFormatted: '342 KB',
      dimensions: '1200 × 1200',
      folder: 'Product Images',
      altText: 'Smart Watch Ultra Edition',
      title: 'Smart Watch Ultra Edition',
      description: 'Product studio photography',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-2',
      name: 'wireless-earbuds-pro.jpg',
      url: 'https://images.unsplash.com/photo-1572569511254-d8f925fe2cbb?w=800',
      mimeType: 'image/jpeg',
      sizeBytes: 295936,
      sizeFormatted: '289 KB',
      dimensions: '1000 × 1000',
      folder: 'Product Images',
      altText: 'Wireless Earbuds Pro TWS',
      title: 'Wireless Earbuds Pro',
      description: 'Bluetooth TWS product photo',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-3',
      name: 'noise-cancelling-headphones.jpg',
      url: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800',
      mimeType: 'image/jpeg',
      sizeBytes: 421888,
      sizeFormatted: '412 KB',
      dimensions: '1400 × 1400',
      folder: 'Product Images',
      altText: 'Noise Cancelling Wireless Headphones',
      title: 'Noise Cancelling Headphones',
      description: 'Studio headphones visual',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-4',
      name: 'hero-gadgets-mega-sale.jpg',
      url: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=800',
      mimeType: 'image/jpeg',
      sizeBytes: 634880,
      sizeFormatted: '620 KB',
      dimensions: '1920 × 800',
      folder: 'Hero Banners',
      altText: 'BanglaXpress Hero Mega Sale Smart Gadgets Banner',
      title: 'Hero Gadgets Mega Sale',
      description: 'Homepage promotional slider banner',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-5',
      name: 'banglaxpress-h1-official-banner.png',
      url: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      mimeType: 'image/png',
      sizeBytes: 117760,
      sizeFormatted: '115 KB',
      dimensions: '1672 × 941',
      folder: 'Hero Banners',
      altText: 'BanglaXpress Official Homepage Banner',
      title: 'BanglaXpress Official H1 Banner',
      description: 'Primary BanglaXpress storefront hero banner',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-h2',
      name: 'banglaxpress-h2-commitment-banner.png',
      url: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      mimeType: 'image/png',
      sizeBytes: 245760,
      sizeFormatted: '240 KB',
      dimensions: '1672 × 941',
      folder: 'Hero Banners',
      altText: 'BanglaXpress Your Choice Our Commitment Banner',
      title: 'BanglaXpress Official H2 Banner',
      description: 'Secondary BanglaXpress storefront & policy hero banner',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-h3',
      name: 'banglaxpress-h3-smart-lifestyle-banner.png',
      url: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      mimeType: 'image/png',
      sizeBytes: 256000,
      sizeFormatted: '250 KB',
      dimensions: '1672 × 941',
      folder: 'Hero Banners',
      altText: 'BanglaXpress Smart Gadgets & Lifestyle Banner',
      title: 'BanglaXpress Official H3 Banner',
      description: 'Third BanglaXpress storefront & policy hero banner',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    },
    {
      id: 'med-6',
      name: 'mechanical-keyboard-rgb.jpg',
      url: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=800',
      mimeType: 'image/jpeg',
      sizeBytes: 522240,
      sizeFormatted: '510 KB',
      dimensions: '1200 × 900',
      folder: 'Product Images',
      altText: 'Mechanical Keyboard & Mouse',
      title: 'Mechanical Keyboard RGB',
      description: 'Computer & Gaming product visual',
      optimized: true,
      uploadedAt: now,
      uploadedBy: 'AdminBX'
    }
  ];

  const initialBanners: CmsHeroBanner[] = [
    {
      id: 'ban-h1',
      placement: 'homepage',
      badge: 'BanglaXpress Official',
      badgeColor: 'bg-emerald-600',
      titleEn: 'BanglaXpress — Shop More, Live Better',
      titleBn: 'BanglaXpress — Shop More, Live Better',
      subtitleEn: 'Authentic Products • Fast Delivery Across Bangladesh • Best Quality Guaranteed',
      subtitleBn: 'নির্ভরযোগ্য প্রতিটি পণ্য • দ্রুত ডেলিভারি সারা বাংলাদেশে • সেরা মানের নিশ্চিত পণ্য',
      desktopImageUrl: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      mobileImageUrl: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      ctaTextEn: 'Shop Now',
      ctaTextBn: 'এখনই কিনুন',
      ctaUrl: '/',
      sortOrder: 1,
      startAt: null,
      endAt: null,
      active: true,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ban-h2',
      placement: 'homepage',
      badge: 'BanglaXpress',
      badgeColor: 'bg-rose-600',
      titleEn: 'Your Choice, Our Commitment',
      titleBn: 'আপনার পছন্দ, আমাদের প্রতিশ্রুতি',
      subtitleEn: 'Trusted Online Shopping • Easy Ordering • Fast Delivery',
      subtitleBn: 'বিশ্বস্ত অনলাইন শপিং • সহজ অর্ডার • দ্রুত ডেলিভারি',
      desktopImageUrl: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      mobileImageUrl: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      ctaTextEn: 'Explore Deals',
      ctaTextBn: 'অফার দেখুন',
      ctaUrl: '/#flash-sale-section',
      sortOrder: 2,
      startAt: null,
      endAt: null,
      active: true,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ban-h3',
      placement: 'homepage',
      badge: 'Smart Gadgets',
      badgeColor: 'bg-rose-600',
      titleEn: 'Make Life Smarter, Every Moment Easier!',
      titleBn: 'জীবন হোক আরও স্মার্ট, প্রতিটি মুহূর্ত হোক সহজ!',
      subtitleEn: 'Gadgets, Electronics, Home Appliances & Lifestyle Essentials — All in One Place.',
      subtitleBn: 'Gadgets, Electronics, Home Appliances & Lifestyle Essentials — সবকিছু এক ঠিকানায়।',
      desktopImageUrl: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      mobileImageUrl: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      ctaTextEn: 'Browse Gadgets',
      ctaTextBn: 'সব পণ্য দেখুন',
      ctaUrl: '/smart-watches',
      sortOrder: 3,
      startAt: null,
      endAt: null,
      active: true,
      createdAt: now,
      updatedAt: now
    }
  ];

  const initialPromotions: CmsPromotionItem[] = [
    {
      id: 'promo-top-bar',
      sectionType: 'announcement_bar',
      badge: 'COD Nationwide',
      titleEn: 'Cash on Delivery Nationwide (Dhaka ৳60, Outside ৳120) • Fast Delivery',
      titleBn: 'সারাদেশে ক্যাশ অন ডেলিভারি (ঢাকা ৬০৳, বাইরে ১২০৳) • দ্রুত ডেলিভারি',
      subtitleEn: '7 Days Replacement Guarantee & bKash / Nagad Supported',
      subtitleBn: '৭ দিনের রিপ্লেসমেন্ট ও বিকাশ/নগদ পেমেন্ট সুবিধা',
      bannerImageUrl: '',
      ctaTextEn: 'Track Order',
      ctaTextBn: 'অর্ডার ট্র্যাক করুন',
      ctaUrl: '/delivery-guide',
      targetType: 'page',
      targetValue: '/delivery-guide',
      bgGradient: 'from-slate-900 to-slate-800',
      startAt: null,
      endAt: null,
      active: true,
      sortOrder: 1,
      updatedAt: now
    },
    {
      id: 'promo-flash-banner',
      sectionType: 'special_offer_banner',
      badge: 'Limited Flash Offer',
      titleEn: '24-Hour Dhaka Express Delivery on Smart Gadgets',
      titleBn: 'স্মার্ট গ্যাজেট ও ইলেকট্রনিক্সে ঢাকা সিটিতে ২৪ ঘণ্টায় এক্সপ্রেস ডেলিভারি!',
      subtitleEn: 'Order today with Cash on Delivery — zero advance required for verified buyers.',
      subtitleBn: 'ঢাকা সিটিতে ২৪ ঘণ্টায় এক্সপ্রেস ডেলিভারি এবং ফ্রি রিটার্ন গ্যারান্টি!',
      bannerImageUrl: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=1200',
      ctaTextEn: 'Explore Collection',
      ctaTextBn: 'কালেকশন দেখুন',
      ctaUrl: '/smart-watches',
      targetType: 'category',
      targetValue: 'Smart Watches',
      bgGradient: 'from-rose-600 to-amber-600',
      startAt: null,
      endAt: null,
      active: true,
      sortOrder: 2,
      updatedAt: now
    }
  ];

  let sortCounter = 1;
  const makeLink = (
    id: string,
    menuLocation: CmsNavigationLink['menuLocation'],
    labelEn: string,
    labelBn: string,
    url: string,
    linkType: 'internal' | 'external' = 'internal',
    openInNewTab = false,
    parentId: string | null = null
  ): CmsNavigationLink => ({
    id,
    menuLocation,
    labelEn,
    labelBn,
    url,
    linkType,
    parentId,
    displayPosition: menuLocation,
    sortOrder: sortCounter++,
    openInNewTab,
    active: true,
    createdAt: now,
    updatedAt: now
  });

  const initialNavLinks: CmsNavigationLink[] = [
    // Footer: Customer Support
    makeLink('nav-fs-1', 'footer_support', 'Contact Us', 'যোগাযোগ করুন', '/contact-us'),
    makeLink('nav-fs-2', 'footer_support', 'About Us', 'আমাদের সম্পর্কে', '/about-us'),
    makeLink('nav-fs-3', 'footer_support', 'Frequently Asked Questions', 'সচরাচর জিজ্ঞাসা (FAQ)', '/faq'),
    makeLink('nav-fs-4', 'footer_support', 'Track My Order', 'অর্ডার ট্র্যাক করুন', '#track-order'),
    makeLink('nav-fs-5', 'footer_support', 'Help Center', 'হেল্প সেন্টার', '/delivery-guide'),

    // Footer: Policies & Information
    makeLink('nav-fp-1', 'footer_policies', 'Return & Refund Policy', 'রিটার্ন ও রিফান্ড পলিসি', '/return-policy'),
    makeLink('nav-fp-2', 'footer_policies', 'Privacy Policy', 'গোপনীয়তা নীতি', '/privacy-policy'),
    makeLink('nav-fp-3', 'footer_policies', 'Terms & Conditions', 'শর্তাবলী', '/terms'),
    makeLink('nav-fp-4', 'footer_policies', 'Delivery & Shipping Guide', 'ডেলিভারি তথ্য', '/delivery-guide'),

    // Footer: Account
    makeLink('nav-fa-1', 'footer_account', 'Track Order', 'অর্ডার ট্র্যাক', '#track-order'),
    makeLink('nav-fa-2', 'footer_account', 'Shopping Cart', 'শপিং কার্ট', '#open-cart'),
    makeLink('nav-fa-3', 'footer_account', 'My Wishlist', 'উইশলিস্ট', '#open-wishlist'),
    makeLink('nav-fa-4', 'footer_account', 'Compare Products', 'পণ্য তুলনা', '#open-compare'),

    // Header Navigation
    makeLink('nav-hm-1', 'header_main', 'About Us', 'আমাদের সম্পর্কে', '/about-us'),
    makeLink('nav-hm-2', 'header_main', 'Contact Us', 'যোগাযোগ', '/contact-us'),
    makeLink('nav-hm-3', 'header_main', 'Delivery Guide', 'ডেলিভারি তথ্য', '/delivery-guide'),
    makeLink('nav-hp-1', 'header_promo', 'Flash Deals', 'ফ্ল্যাশ সেল', '/#flash-sale-section')
  ];

  return {
    pages: initialPages,
    navigationLinks: initialNavLinks,
    mediaFolders: createDefaultMediaFolders(now),
    mediaAssets: initialMedia,
    heroBanners: initialBanners,
    promotions: initialPromotions,
    support: {
      phone: '+8801938812599',
      whatsapp: '+8801938812599',
      email: 'support@banglaxpress.store',
      addressEn: 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh',
      addressBn: 'বনশ্রী প্রজেক্ট, পূর্ব রামপুরা, ঢাকা-১২১৯, বাংলাদেশ',
      businessHoursEn: 'Saturday – Thursday: 9:00 AM – 10:00 PM (BST)',
      businessHoursBn: 'শনিবার – বৃহস্পতিবার: সকাল ৯টা – রাত ১০টা',
      facebookUrl: 'https://www.facebook.com/banglaxpress',
      instagramUrl: 'https://www.instagram.com/banglaxpress',
      youtubeUrl: 'https://www.youtube.com/@banglaxpress',
      contactFormEnabled: true,
      contactRecipientEmail: 'support@banglaxpress.store',
      faqs: [
        {
          id: 'cms-faq-1',
          questionEn: 'Do you offer Cash on Delivery across Bangladesh?',
          questionBn: 'সারা বাংলাদেশে কি ক্যাশ অন ডেলিভারি সুবিধা আছে?',
          answerEn:
            'Yes! You can order with 100% Cash on Delivery anywhere in Dhaka (৳60) and all 64 districts across Bangladesh (৳120).',
          answerBn:
            'হ্যাঁ! ঢাকা সিটিতে মাত্র ৬০ টাকা এবং ঢাকার বাইরে সারাদেশে ১২০ টাকা ডেলিভারি চার্জে ১০০% ক্যাশ অন ডেলিভারি সুবিধা রয়েছে।',
          category: 'Delivery',
          active: true,
          sortOrder: 1
        },
        {
          id: 'cms-faq-2',
          questionEn: 'How long does delivery take?',
          questionBn: 'পণ্য হাতে পেতে কত সময় লাগে?',
          answerEn: 'Inside Dhaka metro: 24–48 hours. Outside Dhaka: 48–72 hours via Steadfast & Pathao.',
          answerBn: 'ঢাকা সিটির ভেতরে ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টার মধ্যে ডেলিভারি পৌঁছে যায়।',
          category: 'Delivery',
          active: true,
          sortOrder: 2
        },
        {
          id: 'cms-faq-3',
          questionEn: 'What is your 7-day return policy?',
          questionBn: '৭ দিনের রিপ্লেসমেন্ট পলিসি কীভাবে কাজ করে?',
          answerEn:
            'If a product arrives damaged or defective, notify support within 7 days for an instant replacement or full refund.',
          answerBn:
            'পণ্য ত্রুটিপূর্ণ বা ক্ষতিগ্রস্ত হলে ডেলিভারির ৭ দিনের মধ্যে জানালে বিনামূল্যে রিপ্লেসমেন্ট অথবা রিফান্ড পাবেন।',
          category: 'Returns',
          active: true,
          sortOrder: 3
        }
      ],
      updatedAt: now
    },
    contactSubmissions: [],
    settings: {
      defaultLanguage: 'bn',
      fallbackLanguage: 'en',
      enableScheduledPublishing: true,
      sanitizeHtmlStrict: true,
      autoCreate301OnSlugChange: true,
      updatedAt: now
    },
    activityLogs: [
      {
        id: `cms-log-init-${Date.now()}`,
        actor: 'System',
        actorRole: 'super_admin',
        module: 'settings',
        action: 'Initialized BanglaXpress CMS database',
        details: 'Preserved all 5 existing policy pages, media library assets, and storefront banners.',
        timestamp: now
      }
    ]
  };
}

export function appendCmsLog(
  cms: CmsDatabaseState,
  entry: Omit<CmsActivityLog, 'id' | 'timestamp'>
) {
  cms.activityLogs.unshift({
    id: `cms-log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (cms.activityLogs.length > 250) {
    cms.activityLogs = cms.activityLogs.slice(0, 250);
  }
}

export function isWithinScheduleWindow(startAt: string | null, endAt: string | null, nowMs = Date.now()): boolean {
  if (startAt) {
    const startMs = Date.parse(startAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }
  if (endAt) {
    const endMs = Date.parse(endAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }
  return true;
}

export function runCmsScheduler(cms: CmsDatabaseState): boolean {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  let mutated = false;

  if (cms.settings?.enableScheduledPublishing !== false) {
    for (const page of cms.pages) {
      if (page.status === 'scheduled' && page.scheduledAt) {
        const schedMs = Date.parse(page.scheduledAt);
        if (!Number.isNaN(schedMs) && schedMs <= nowMs) {
          page.status = 'published';
          page.updatedAt = nowIso;
          page.updatedBy = 'Scheduler';
          appendCmsLog(cms, {
            actor: 'Scheduler',
            actorRole: 'system',
            module: 'pages',
            action: `Auto-published scheduled page "${page.titleEn}"`,
            details: `Slug: ${page.slug}`,
          });
          mutated = true;
        }
      }
    }
  }

  for (const banner of cms.heroBanners) {
    if (banner.active && banner.endAt) {
      const endMs = Date.parse(banner.endAt);
      if (!Number.isNaN(endMs) && endMs < nowMs) {
        banner.active = false;
        banner.updatedAt = nowIso;
        appendCmsLog(cms, {
          actor: 'Scheduler',
          actorRole: 'system',
          module: 'banners',
          action: `Auto-expired hero banner "${banner.titleEn}"`,
          details: `End date reached (${banner.endAt})`
        });
        mutated = true;
      }
    }
  }

  for (const promo of cms.promotions) {
    if (promo.active && promo.endAt) {
      const endMs = Date.parse(promo.endAt);
      if (!Number.isNaN(endMs) && endMs < nowMs) {
        promo.active = false;
        promo.updatedAt = nowIso;
        mutated = true;
      }
    }
  }

  return mutated;
}

export function validateNavigationLinks(
  links: CmsNavigationLink[],
  pages: CmsPageRecord[],
  collections: Array<{ slug: string; title: string }>,
  products: Product[],
  redirects: Array<{ fromPath: string; toPath: string; enabled: boolean }>
): CmsLinkValidationIssue[] {
  const issues: CmsLinkValidationIssue[] = [];
  const staticValidPaths = new Set([
    '/',
    '/cart',
    '/checkout',
    '/all',
    '/flash-deals',
    '#track-order',
    '#open-cart',
    '#open-wishlist',
    '#open-compare',
    '/#flash-sale-section'
  ]);

  const slugifyCategory = (text: string) =>
    String(text || '')
      .toLowerCase()
      .trim()
      .replace(/&/g, '-and-')
      .replace(/['"`]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/--+/g, '-')
      .replace(/^-+|-+$/g, '');

  const coreStorefrontCategorySlugs = [
    '/best-sellers',
    '/computer-and-gaming',
    '/earbuds-and-audio',
    '/earbuds-audio',
    '/electronics',
    '/gadgets-and-electronics',
    '/gadgets-electronics',
    '/health-and-fitness',
    '/health-and-grooming',
    '/home-and-kitchen',
    '/home-kitchen',
    '/home-decor',
    '/kitchen-accessories',
    '/mens-caps',
    '/mens-caps-and-fashion',
    '/mobile-accessories',
    '/power-and-charging',
    '/power-charging',
    '/smart-watches'
  ];

  const collectionPaths = new Set<string>([
    ...coreStorefrontCategorySlugs,
    ...collections.flatMap((c) => {
      const s1 = `/${slugifyCategory(c.slug || c.title)}`;
      const s2 = `/${slugifyCategory(c.title)}`;
      return [s1, s2];
    }),
    ...products.map((p) => `/${slugifyCategory(p.category || 'all')}`)
  ]);
  const pageBySlug = new Map<string, CmsPageRecord>();
  for (const p of pages) {
    pageBySlug.set(p.slug.toLowerCase(), p);
  }
  const productPaths = new Set(
    products.map((p) => {
      const catSlug = slugifyCategory(p.category || 'all');
      const prodSlug = slugifyCategory(p.slug || p.name || p.id);
      return `/${catSlug}/${prodSlug}`;
    })
  );

  // Detect duplicate links within the same menu location
  const seenMenuUrl = new Map<string, string>();

  for (const link of links) {
    const rawUrl = (link.url || '').trim();
    if (!rawUrl) {
      issues.push({
        linkId: link.id,
        label: link.labelEn,
        menuLocation: link.menuLocation,
        url: rawUrl,
        issueType: 'invalid_url',
        severity: 'error',
        message: `Navigation link "${link.labelEn}" has an empty destination URL.`
      });
      continue;
    }

    const dupKey = `${link.menuLocation}::${rawUrl.toLowerCase()}`;
    if (seenMenuUrl.has(dupKey)) {
      issues.push({
        linkId: link.id,
        label: link.labelEn,
        menuLocation: link.menuLocation,
        url: rawUrl,
        issueType: 'duplicate_link',
        severity: 'warning',
        message: `Duplicate link URL "${rawUrl}" found inside ${link.menuLocation} (also used by "${seenMenuUrl.get(dupKey)}").`
      });
    } else {
      seenMenuUrl.set(dupKey, link.labelEn);
    }

    if (link.linkType === 'external' || /^https?:\/\//i.test(rawUrl)) {
      if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawUrl)) {
        issues.push({
          linkId: link.id,
          label: link.labelEn,
          menuLocation: link.menuLocation,
          url: rawUrl,
          issueType: 'invalid_url',
          severity: 'error',
          message: `External URL "${rawUrl}" is not a valid http(s) address.`
        });
      }
      continue;
    }

    // Internal URL checks
    if (!rawUrl.startsWith('/') && !rawUrl.startsWith('#')) {
      issues.push({
        linkId: link.id,
        label: link.labelEn,
        menuLocation: link.menuLocation,
        url: rawUrl,
        issueType: 'invalid_url',
        severity: 'error',
        message: `Internal URL "${rawUrl}" should start with "/" or "#".`
      });
      continue;
    }

    const cleanPath = rawUrl.split('?')[0].split('#')[0].toLowerCase() || '/';
    if (staticValidPaths.has(rawUrl.toLowerCase()) || staticValidPaths.has(cleanPath)) continue;
    if (collectionPaths.has(cleanPath) || productPaths.has(cleanPath)) continue;

    // Check active redirect
    const redirectRule = redirects.find((r) => r.enabled && r.fromPath.toLowerCase() === cleanPath);
    if (redirectRule) {
      if (redirectRule.fromPath.toLowerCase() === redirectRule.toPath.toLowerCase()) {
        issues.push({
          linkId: link.id,
          label: link.labelEn,
          menuLocation: link.menuLocation,
          url: rawUrl,
          issueType: 'redirect_error',
          severity: 'error',
          message: `Link "${rawUrl}" triggers a self-redirect loop.`
        });
      }
      continue;
    }

    const matchedPage = pageBySlug.get(cleanPath);
    if (matchedPage) {
      if (matchedPage.status !== 'published') {
        issues.push({
          linkId: link.id,
          label: link.labelEn,
          menuLocation: link.menuLocation,
          url: rawUrl,
          issueType: 'unpublished_target',
          severity: 'warning',
          message: `Link "${link.labelEn}" points to "${matchedPage.titleEn}" (${rawUrl}), which is currently ${matchedPage.status.toUpperCase()}.`
        });
      }
    } else if (!cleanPath.startsWith('/collections/')) {
      issues.push({
        linkId: link.id,
        label: link.labelEn,
        menuLocation: link.menuLocation,
        url: rawUrl,
        issueType: 'broken_internal',
        severity: 'error',
        message: `Broken internal link: "${rawUrl}" does not match any published page, category, or storefront route.`
      });
    }
  }

  return issues;
}

export function analyzeCmsPageSeo(
  page: CmsPageRecord,
  allPages: CmsPageRecord[]
): CmsPageSeoAnalysis {
  const issues: CmsPageSeoAnalysis['issues'] = [];
  let score = 100;

  const title = (page.seo.seoTitleEn || '').trim();
  const desc = (page.seo.metaDescriptionEn || '').trim();
  const content = `${page.contentEn || ''} ${page.contentBn || ''}`;

  if (!title) {
    score -= 20;
    issues.push({
      severity: 'critical',
      code: 'MISSING_TITLE',
      message: 'Missing SEO Title.',
      recommendation: 'Add a unique English SEO title between 35 and 60 characters.'
    });
  } else if (title.length < 30 || title.length > 65) {
    score -= 8;
    issues.push({
      severity: 'warning',
      code: 'TITLE_LENGTH',
      message: `SEO Title length is ${title.length} chars (ideal 35–60).`,
      recommendation: 'Refine SEO title length so search engines display it without truncation.'
    });
  }

  if (!desc) {
    score -= 20;
    issues.push({
      severity: 'critical',
      code: 'MISSING_DESCRIPTION',
      message: 'Missing Meta Description.',
      recommendation: 'Write a compelling 120–158 character meta description.'
    });
  } else if (desc.length < 90 || desc.length > 165) {
    score -= 8;
    issues.push({
      severity: 'warning',
      code: 'DESCRIPTION_LENGTH',
      message: `Meta description is ${desc.length} chars (ideal 120–158).`,
      recommendation: 'Adjust meta description length for optimal Google SERP snippets.'
    });
  }

  const dupTitle = allPages.some(
    (other) => other.id !== page.id && (other.seo.seoTitleEn || '').trim().toLowerCase() === title.toLowerCase() && Boolean(title)
  );
  if (dupTitle) {
    score -= 12;
    issues.push({
      severity: 'critical',
      code: 'DUPLICATE_METADATA',
      message: 'Duplicate SEO Title detected across another CMS page.',
      recommendation: 'Give each page a unique SEO title to avoid keyword cannibalization.'
    });
  }

  if (!/<h1[\s>]/i.test(page.contentEn || '')) {
    score -= 12;
    issues.push({
      severity: 'critical',
      code: 'MISSING_H1',
      message: 'Page content does not contain an <h1> heading.',
      recommendation: 'Add an H1 heading in the Advanced Page Editor.'
    });
  }

  if (/<h3[\s>]/i.test(content) && !/<h2[\s>]/i.test(content)) {
    score -= 5;
    issues.push({
      severity: 'warning',
      code: 'HEADING_HIERARCHY',
      message: 'Heading hierarchy skips from H1 to H3 without H2.',
      recommendation: 'Use sequential H1 → H2 → H3 headings for better accessibility and SEO.'
    });
  }

  const imgTags = [...content.matchAll(/<img\b[^>]*>/gi)];
  const missingAltCount = imgTags.filter((m) => !/\balt\s*=\s*["'][^"']+["']/i.test(m[0])).length;
  if (missingAltCount > 0 || (page.featuredImage && !page.featuredImageAlt.trim())) {
    score -= 10;
    issues.push({
      severity: 'warning',
      code: 'MISSING_IMAGE_ALT',
      message: `${missingAltCount + (page.featuredImage && !page.featuredImageAlt.trim() ? 1 : 0)} image(s) missing descriptive Alt text.`,
      recommendation: 'Provide concise Alt text on images for accessibility and Google Image search.'
    });
  }

  const canonical = (page.seo.canonicalUrl || '').trim();
  if (!canonical || !/^https:\/\/banglaxpress\.store\//i.test(canonical)) {
    score -= 10;
    issues.push({
      severity: 'warning',
      code: 'CANONICAL_URL',
      message: 'Canonical URL is missing or does not reference https://banglaxpress.store.',
      recommendation: `Set canonical URL to https://banglaxpress.store${page.slug}.`
    });
  }

  // Check broken internal links inside page HTML
  const validSlugs = new Set([
    '/',
    '/cart',
    '/collections',
    ...allPages.filter((p) => p.status === 'published').map((p) => p.slug.toLowerCase())
  ]);
  const hrefs = [...content.matchAll(/\bhref\s*=\s*["'](\/[^"'#?]+)/gi)].map((m) =>
    m[1].toLowerCase()
  );
  const brokenInside = hrefs.filter(
    (h) =>
      !validSlugs.has(h) &&
      !h.startsWith('/collections/') &&
      !h.startsWith('/cms-media/') &&
      !h.startsWith('/api/cms-media/')
  );
  if (brokenInside.length > 0) {
    score -= 10;
    issues.push({
      severity: 'warning',
      code: 'BROKEN_INTERNAL_LINK',
      message: `Content links to unverified path(s): ${brokenInside.join(', ')}`,
      recommendation: 'Update hyperlink targets to live storefront URLs or published CMS pages.'
    });
  }

  return {
    pageId: page.id,
    score: Math.max(0, Math.min(100, score)),
    issues
  };
}

export function normalizeMediaUrlForMatch(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let next = raw.trim();
  if (!next || next === 'undefined' || next === 'null') return '';
  if (next.startsWith('cms-media/') || next.startsWith('assets/') || next.startsWith('api/cms-media/')) {
    next = `/${next}`;
  }
  const sameHostMatch = next.match(/^https?:\/\/(?:www\.)?banglaxpress\.(?:store|com)(\/.*)$/i);
  if (sameHostMatch && sameHostMatch[1]) {
    next = sameHostMatch[1];
  }
  if (next.startsWith('/cms-media/')) {
    next = `/api${next}`;
  }
  return next;
}

function areMediaUrlsEquivalent(a?: string | null, b?: string | null, assetName?: string): boolean {
  const na = normalizeMediaUrlForMatch(a);
  const nb = normalizeMediaUrlForMatch(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.startsWith('/api/cms-media/') && nb.startsWith('/api/cms-media/')) {
    if (path.basename(na.split('?')[0]) === path.basename(nb.split('?')[0])) return true;
  }
  if (assetName && na.includes(assetName) && nb.includes(assetName)) {
    return path.basename(na.split('?')[0]) === path.basename(nb.split('?')[0]);
  }
  return false;
}

export function detectImageDimensionsFromBuffer(buffer: Buffer, mimeType = ''): string {
  try {
    if (mimeType === 'image/svg+xml') return 'Vector SVG';
    if (mimeType === 'application/pdf') return 'PDF Document';
    if (mimeType.startsWith('video/')) return 'MP4 Video';
    if (!buffer || buffer.length < 24) return 'Image';

    // PNG: 8-byte signature + IHDR chunk (width at 16..19, height at 20..23)
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      const w = buffer.readUInt32BE(16);
      const h = buffer.readUInt32BE(20);
      if (w > 0 && h > 0 && w < 30000 && h < 30000) return `${w} × ${h}`;
    }

    // GIF: GIF87a / GIF89a (width LE at 6..7, height LE at 8..9)
    if (buffer.slice(0, 3).toString('ascii') === 'GIF') {
      const w = buffer.readUInt16LE(6);
      const h = buffer.readUInt16LE(8);
      if (w > 0 && h > 0) return `${w} × ${h}`;
    }

    // WebP: RIFF....WEBP
    if (
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    ) {
      const chunkHeader = buffer.slice(12, 16).toString('ascii');
      if (chunkHeader === 'VP8X' && buffer.length >= 30) {
        const w = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
        const h = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
        if (w > 0 && h > 0) return `${w} × ${h}`;
      } else if (chunkHeader === 'VP8L' && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        const w = (bits & 0x3fff) + 1;
        const h = ((bits >> 14) & 0x3fff) + 1;
        if (w > 0 && h > 0) return `${w} × ${h}`;
      } else if (chunkHeader === 'VP8 ' && buffer.length >= 30) {
        const w = buffer.readUInt16LE(26) & 0x3fff;
        const h = buffer.readUInt16LE(28) & 0x3fff;
        if (w > 0 && h > 0) return `${w} × ${h}`;
      }
    }

    // JPEG: scan SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15 markers
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        const segLen = buffer.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        const isSof =
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSof && offset + 8 < buffer.length) {
          const h = buffer.readUInt16BE(offset + 5);
          const w = buffer.readUInt16BE(offset + 7);
          if (w > 0 && h > 0) return `${w} × ${h}`;
        }
        offset += 2 + segLen;
      }
    }
  } catch {
    // ignore malformed header
  }
  return 'Image';
}

export function findMediaAssetUsage(
  asset: CmsMediaAsset,
  cms: CmsDatabaseState,
  products: Product[],
  collections: Array<{ id: string; title: string; image?: string }>,
  seoState?: SeoMarketingState
): CmsMediaUsageItem[] {
  const url = normalizeMediaUrlForMatch(asset.url);
  if (!url) return [];
  const usages: CmsMediaUsageItem[] = [];

  for (const prod of products) {
    const matchedFields: string[] = [];
    if (prod.images?.some((img) => areMediaUrlsEquivalent(img, url, asset.name))) {
      matchedFields.push('images');
    }
    if (prod.mediaItems?.some((m) => areMediaUrlsEquivalent(m?.url, url, asset.name))) {
      matchedFields.push('media gallery');
    }
    if (prod.variants?.some((v) => areMediaUrlsEquivalent(v?.image, url, asset.name))) {
      matchedFields.push('variants');
    }
    if (
      areMediaUrlsEquivalent(prod.seo?.ogImage, url, asset.name) ||
      areMediaUrlsEquivalent(prod.seo?.twitterImage, url, asset.name)
    ) {
      matchedFields.push('SEO image');
    }
    if (matchedFields.length > 0) {
      usages.push({
        sourceType: 'product',
        sourceId: prod.id,
        sourceName: prod.name,
        field: Array.from(new Set(matchedFields)).join(', ')
      });
    }
  }

  for (const col of collections) {
    if (areMediaUrlsEquivalent(col.image, url, asset.name)) {
      usages.push({
        sourceType: 'category',
        sourceId: col.id,
        sourceName: col.title,
        field: 'image'
      });
    }
  }

  for (const page of cms.pages) {
    if (
      areMediaUrlsEquivalent(page.featuredImage, url, asset.name) ||
      areMediaUrlsEquivalent(page.seo.ogImage, url, asset.name) ||
      page.contentEn.includes(url) ||
      page.contentBn.includes(url) ||
      (asset.url && (page.contentEn.includes(asset.url) || page.contentBn.includes(asset.url)))
    ) {
      usages.push({
        sourceType: 'page',
        sourceId: page.id,
        sourceName: page.titleEn,
        field: 'content / featuredImage'
      });
    }
  }

  for (const ban of cms.heroBanners) {
    if (
      areMediaUrlsEquivalent(ban.desktopImageUrl, url, asset.name) ||
      areMediaUrlsEquivalent(ban.mobileImageUrl, url, asset.name)
    ) {
      usages.push({
        sourceType: 'banner',
        sourceId: ban.id,
        sourceName: ban.titleEn,
        field: 'banner image'
      });
    }
  }

  for (const promo of cms.promotions) {
    if (areMediaUrlsEquivalent(promo.bannerImageUrl, url, asset.name)) {
      usages.push({
        sourceType: 'promotion',
        sourceId: promo.id,
        sourceName: promo.titleEn,
        field: 'promotion banner'
      });
    }
  }

  if (seoState?.pagesMetadata) {
    for (const meta of seoState.pagesMetadata) {
      if (areMediaUrlsEquivalent(meta.ogImage, url, asset.name)) {
        usages.push({
          sourceType: 'seo',
          sourceId: meta.pageKey,
          sourceName: meta.entityName || meta.path,
          field: 'SEO OG image'
        });
      }
    }
  }

  return usages;
}

function formatFileBytes(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return '250 KB';
  return sizeBytes >= 1024 * 1024
    ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`
    : `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

function inferMimeFromUrlOrExt(rawUrl: string): string {
  const clean = rawUrl.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.mp4')) return 'video/mp4';
  if (clean.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function resolveLocalDiskAssetInfo(rawUrl: string): {
  sizeBytes?: number;
  sizeFormatted?: string;
  mimeType?: string;
  dimensions?: string;
  contentHash?: string;
} | null {
  const clean = normalizeMediaUrlForMatch(rawUrl).split('?')[0];
  let diskPath: string | null = null;
  if (clean.startsWith('/api/cms-media/')) {
    const fn = path.basename(clean);
    const candidate = path.join(CMS_UPLOADS_DIR, fn);
    if (fs.existsSync(candidate)) diskPath = candidate;
  } else if (clean.startsWith('/assets/aistudio/')) {
    const fn = path.basename(clean);
    const rootDir = path.resolve(CMS_MODULE_DIR, '..');
    for (const base of [process.cwd(), rootDir]) {
      for (const sub of ['public', 'dist']) {
        const candidate = path.join(base, sub, 'assets', 'aistudio', fn);
        if (fs.existsSync(candidate)) {
          diskPath = candidate;
          break;
        }
      }
      if (diskPath) break;
    }
  }
  if (!diskPath) return null;
  try {
    const buf = fs.readFileSync(diskPath);
    const mimeType = inferMimeFromUrlOrExt(clean);
    const contentHash = crypto.createHash('sha256').update(buf).digest('hex');
    const dimensions = detectImageDimensionsFromBuffer(buf, mimeType);
    return {
      sizeBytes: buf.length,
      sizeFormatted: formatFileBytes(buf.length),
      mimeType,
      dimensions,
      contentHash
    };
  } catch {
    return null;
  }
}

export function syncMediaUrlToLibrary(
  cms: CmsDatabaseState,
  params: {
    url: string;
    folder?: CmsMediaFolder;
    name?: string;
    altText?: string;
    title?: string;
    description?: string;
    actor?: string;
    mimeType?: string;
    dimensions?: string;
    sizeBytes?: number;
    sizeFormatted?: string;
    contentHash?: string;
  }
): { asset: CmsMediaAsset | null; created: boolean } {
  const normalizedUrl = normalizeMediaUrlForMatch(params.url);
  if (!normalizedUrl || normalizedUrl.startsWith('data:image/svg+xml')) {
    return { asset: null, created: false };
  }

  const existing = cms.mediaAssets.find(
    (m) =>
      areMediaUrlsEquivalent(m.url, normalizedUrl) ||
      (params.contentHash && m.contentHash && m.contentHash === params.contentHash)
  );
  if (existing) {
    return { asset: existing, created: false };
  }

  const diskInfo = resolveLocalDiskAssetInfo(normalizedUrl);
  const urlPath = normalizedUrl.split('?')[0];
  const rawBaseName = path.basename(urlPath) || 'product-image.jpg';
  const safeName = (params.name || rawBaseName || 'product-image.jpg').slice(0, 120);
  const mimeType = params.mimeType || diskInfo?.mimeType || inferMimeFromUrlOrExt(normalizedUrl);
  const sizeBytes = params.sizeBytes ?? diskInfo?.sizeBytes ?? 0;
  const sizeFormatted =
    params.sizeFormatted ||
    diskInfo?.sizeFormatted ||
    (sizeBytes > 0 ? formatFileBytes(sizeBytes) : 'External CDN');
  const dimensions = params.dimensions || diskInfo?.dimensions || 'Image';

  const asset: CmsMediaAsset = {
    id: `med-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    name: safeName,
    url: normalizedUrl,
    mimeType,
    sizeBytes,
    sizeFormatted,
    dimensions,
    folder: params.folder || 'Product Images',
    altText: (params.altText || params.title || safeName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')).slice(0, 180),
    title: (params.title || safeName).slice(0, 140),
    description: (params.description || '').slice(0, 400),
    optimized: true,
    uploadedAt: new Date().toISOString(),
    uploadedBy: params.actor || 'AdminBX',
    ...(params.contentHash || diskInfo?.contentHash
      ? { contentHash: params.contentHash || diskInfo?.contentHash }
      : {}),
    focalPoint: { x: 50, y: 50 }
  };

  cms.mediaAssets.unshift(asset);
  return { asset, created: true };
}

export function syncProductMediaToLibrary(
  cms: CmsDatabaseState,
  product: Product,
  actor = 'AdminBX'
): number {
  let added = 0;
  const seen = new Set<string>();
  const candidates: Array<{ url: string; mediaItemId?: string }> = [];

  if (Array.isArray(product.mediaItems) && product.mediaItems.length > 0) {
    const sortedMedia = [...product.mediaItems].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    for (const item of sortedMedia) {
      if (item?.url) candidates.push({ url: item.url, mediaItemId: item.id });
    }
  } else if (Array.isArray(product.images)) {
    for (const url of product.images) {
      if (url) candidates.push({ url });
    }
  }

  candidates.forEach((cand, idx) => {
    const norm = normalizeMediaUrlForMatch(cand.url);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    const { asset, created } = syncMediaUrlToLibrary(cms, {
      url: norm,
      folder: 'Product Images',
      altText: `${product.name || 'Product'} image ${idx + 1}`,
      title: product.name ? `${product.name} (${idx + 1})` : undefined,
      description: `Product image attached to "${product.name || product.id}"`,
      actor
    });
    if (created) added++;
    if (asset && Array.isArray(product.mediaItems)) {
      const matchedItem = product.mediaItems.find((m) => areMediaUrlsEquivalent(m?.url, norm));
      if (matchedItem && !matchedItem.mediaAssetId) {
        matchedItem.mediaAssetId = asset.id;
      }
    }
  });

  return added;
}

export function syncCollectionMediaToLibrary(
  cms: CmsDatabaseState,
  collection: { id: string; title: string; image?: string },
  actor = 'AdminBX'
): boolean {
  if (!collection?.image) return false;
  const { created } = syncMediaUrlToLibrary(cms, {
    url: collection.image,
    folder: 'Category Images',
    altText: `${collection.title || 'Category'} image`,
    title: collection.title ? `${collection.title} Category Logo` : undefined,
    description: `Category/Collection logo for "${collection.title || collection.id}"`,
    actor
  });
  return created;
}

export function migrateExistingCatalogMediaToLibrary(
  cms: CmsDatabaseState,
  products: Product[],
  collections: Array<{ id: string; title: string; image?: string }>
): boolean {
  let changed = false;

  // Backfill real file metadata/hash on existing local assets if missing
  for (const asset of cms.mediaAssets) {
    if (!asset.contentHash || !asset.sizeBytes || asset.dimensions === 'Image') {
      const info = resolveLocalDiskAssetInfo(asset.url);
      if (info) {
        if (!asset.contentHash && info.contentHash) {
          asset.contentHash = info.contentHash;
          changed = true;
        }
        if ((!asset.sizeBytes || asset.sizeBytes === 0) && info.sizeBytes) {
          asset.sizeBytes = info.sizeBytes;
          asset.sizeFormatted = info.sizeFormatted || asset.sizeFormatted;
          changed = true;
        }
        if ((!asset.dimensions || asset.dimensions === 'Image') && info.dimensions && info.dimensions !== 'Image') {
          asset.dimensions = info.dimensions;
          changed = true;
        }
      }
    }
  }

  for (const prod of products) {
    if (syncProductMediaToLibrary(cms, prod, 'System Migration') > 0) {
      changed = true;
    }
  }
  for (const col of collections) {
    if (syncCollectionMediaToLibrary(cms, col, 'System Migration')) {
      changed = true;
    }
  }
  return changed;
}

export function saveUploadedCmsFile(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  existingAssets?: CmsMediaAsset[];
}):
  | {
      ok: true;
      publicUrl: string;
      sizeBytes: number;
      sizeFormatted: string;
      dimensions: string;
      contentHash: string;
      reusedExistingAsset?: CmsMediaAsset;
    }
  | { ok: false; error: string } {
  const ALLOWED_MIMES: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/avif': '.avif',
    'image/svg+xml': '.svg',
    'image/gif': '.gif',
    'video/mp4': '.mp4',
    'application/pdf': '.pdf'
  };

  const normalizedMime = String(params.mimeType || '').toLowerCase().trim();
  const ext = ALLOWED_MIMES[normalizedMime];
  if (!ext) {
    return {
      ok: false,
      error: `Unsupported file type "${params.mimeType}". Allowed: JPG, JPEG, PNG, WebP, AVIF, SVG, GIF, MP4, PDF.`
    };
  }

  const rawB64 = String(params.base64Data || '').replace(/^data:[^;]+;base64,/i, '');
  let buffer = Buffer.from(rawB64, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'Uploaded file payload is empty.' };
  }
  if (buffer.length > 20 * 1024 * 1024) {
    return { ok: false, error: 'File exceeds maximum 20 MB upload size limit.' };
  }

  if (normalizedMime === 'image/svg+xml') {
    const cleanSvg = sanitizeSvgContent(buffer.toString('utf8'));
    if (!cleanSvg.includes('<svg')) {
      return { ok: false, error: 'Invalid SVG file payload.' };
    }
    buffer = Buffer.from(cleanSvg, 'utf8');
  }

  const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const dimensions = detectImageDimensionsFromBuffer(buffer, normalizedMime);
  const sizeBytes = buffer.length;
  const sizeFormatted = formatFileBytes(sizeBytes);

  // Deduplicate identical uploads if matching asset + physical file already exist
  if (Array.isArray(params.existingAssets)) {
    const matched = params.existingAssets.find((a) => {
      if (a.contentHash && a.contentHash === contentHash) {
        const cleanUrl = normalizeMediaUrlForMatch(a.url).split('?')[0];
        if (cleanUrl.startsWith('/api/cms-media/')) {
          return fs.existsSync(path.join(CMS_UPLOADS_DIR, path.basename(cleanUrl)));
        }
        return true;
      }
      return false;
    });
    if (matched) {
      return {
        ok: true,
        publicUrl: normalizeMediaUrlForMatch(matched.url),
        sizeBytes: matched.sizeBytes || sizeBytes,
        sizeFormatted: matched.sizeFormatted || sizeFormatted,
        dimensions: matched.dimensions && matched.dimensions !== 'Image' ? matched.dimensions : dimensions,
        contentHash,
        reusedExistingAsset: matched
      };
    }
  }

  if (!fs.existsSync(CMS_UPLOADS_DIR)) {
    fs.mkdirSync(CMS_UPLOADS_DIR, { recursive: true });
  }

  const baseName = path
    .basename(params.fileName || 'asset', path.extname(params.fileName || ''))
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'cms-asset';

  const safeFilename = `${baseName}-${Date.now()}${ext}`;
  const fullPath = path.join(CMS_UPLOADS_DIR, safeFilename);
  fs.writeFileSync(fullPath, buffer);

  return {
    ok: true,
    publicUrl: `/api/cms-media/${safeFilename}`,
    sizeBytes,
    sizeFormatted,
    dimensions,
    contentHash
  };
}

export function getCmsUploadsDir(): string {
  if (!fs.existsSync(CMS_UPLOADS_DIR)) {
    fs.mkdirSync(CMS_UPLOADS_DIR, { recursive: true });
  }
  return CMS_UPLOADS_DIR;
}

export function syncCmsPagesToSeoMetadata(cms: CmsDatabaseState, seoState: SeoMarketingState) {
  const nonCms = seoState.pagesMetadata.filter((m) => !m.pageKey.startsWith('cms:'));
  const cmsSeoEntries = cms.pages.map((p) => {
    const type = p.category === 'Policies' || p.category === 'Customer Support' ? 'static' : 'landing';
    return {
      pageKey: `cms:${p.id}`,
      pageType: type as 'static' | 'landing',
      entityId: p.id,
      entityName: p.titleEn,
      path: p.slug,
      seoTitle: p.seo.seoTitleEn || p.titleEn,
      metaDescription: p.seo.metaDescriptionEn || p.descriptionEn,
      focusKeyword: p.seo.focusKeyword || '',
      secondaryKeywords: [],
      slug: p.slug.replace(/^\//, ''),
      canonicalUrl: p.seo.canonicalUrl || `${SITE_ORIGIN}${p.slug}`,
      ogTitle: p.seo.ogTitle || p.seo.seoTitleEn || p.titleEn,
      ogDescription: p.seo.ogDescription || p.seo.metaDescriptionEn || p.descriptionEn,
      ogImage: p.seo.ogImage || p.featuredImage || '',
      robotsIndex: (p.status === 'published' ? p.seo.robotsIndex : 'noindex') as 'index' | 'noindex',
      robotsFollow: p.seo.robotsFollow,
      bodyContent: `${p.contentEn}\n${p.contentBn}`,
      imageAltCount: p.featuredImage && p.featuredImageAlt ? 1 : 0,
      missingImageAltCount: p.featuredImage && !p.featuredImageAlt ? 1 : 0,
      internalLinksCount: (p.contentEn.match(/href="\//g) || []).length,
      brokenLinksCount: 0,
      updatedAt: p.updatedAt,
      updatedBy: p.updatedBy
    };
  });
  seoState.pagesMetadata = [...nonCms, ...cmsSeoEntries];
}

export function buildCmsAdminBootstrap(
  cms: CmsDatabaseState,
  collections: Array<{ slug: string; title: string }>,
  products: Product[],
  seoState?: SeoMarketingState
): CmsAdminBootstrapPayload {
  const redirects = seoState?.technicalSeo?.redirects || [];
  const linkIssues = validateNavigationLinks(
    cms.navigationLinks,
    cms.pages,
    collections,
    products,
    redirects
  );

  const seoAnalyses: Record<string, CmsPageSeoAnalysis> = {};
  for (const p of cms.pages) {
    seoAnalyses[p.id] = analyzeCmsPageSeo(p, cms.pages);
  }

  const nowMs = Date.now();
  const activeBanners = cms.heroBanners.filter(
    (b) => b.active && isWithinScheduleWindow(b.startAt, b.endAt, nowMs)
  ).length;
  const activePromotions = cms.promotions.filter(
    (pr) => pr.active && isWithinScheduleWindow(pr.startAt, pr.endAt, nowMs)
  ).length;

  const summary: CmsSummaryStats = {
    totalPages: cms.pages.length,
    publishedPages: cms.pages.filter((p) => p.status === 'published').length,
    draftPages: cms.pages.filter((p) => p.status === 'draft').length,
    scheduledPages: cms.pages.filter((p) => p.status === 'scheduled').length,
    unpublishedPages: cms.pages.filter((p) => p.status === 'unpublished').length,
    archivedPages: cms.pages.filter((p) => p.status === 'archived').length,
    totalMediaFiles: cms.mediaAssets.length,
    activeBanners,
    activePromotions,
    brokenLinksCount: linkIssues.length,
    recentlyUpdatedPages: [...cms.pages]
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 5)
      .map((p) => ({
        id: p.id,
        titleEn: p.titleEn,
        slug: p.slug,
        status: p.status,
        updatedAt: p.updatedAt,
        updatedBy: p.updatedBy
      }))
  };

  ensureCmsMediaFolders(cms);

  return {
    summary,
    pages: [...cms.pages].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    templates: CMS_PAGE_TEMPLATES,
    navigationLinks: [...cms.navigationLinks].sort((a, b) => a.sortOrder - b.sortOrder),
    linkIssues,
    seoAnalyses,
    mediaFolders: cms.mediaFolders || createDefaultMediaFolders(),
    mediaAssets: cms.mediaAssets,
    heroBanners: [...cms.heroBanners].sort((a, b) => a.sortOrder - b.sortOrder),
    promotions: [...cms.promotions].sort((a, b) => a.sortOrder - b.sortOrder),
    support: cms.support,
    contactSubmissions: (cms.contactSubmissions || []).map((sub) => ({
      ...sub,
      status: sub.status === 'read' ? 'in_progress' : sub.status,
      recipientEmail: sub.recipientEmail || CONTACT_RECIPIENT_EMAIL,
      sourceWebsite: sub.sourceWebsite || CONTACT_WEBSITE_URL,
      emailDeliveryStatus: sub.emailDeliveryStatus || 'failed',
      deliveryAttempts: Array.isArray(sub.deliveryAttempts) ? sub.deliveryAttempts : [],
      adminReplies: Array.isArray(sub.adminReplies) ? sub.adminReplies : []
    })),
    emailTransportStatus: getEmailTransportStatus(),
    settings: cms.settings,
    activityLogs: cms.activityLogs,
    roles: CMS_ROLES_LIST
  };
}

export function buildCmsPublicPayload(
  cms: CmsDatabaseState,
  seoState?: SeoMarketingState,
  options?: { leanHomepage?: boolean }
): CmsPublicStorefrontPayload {
  const nowMs = Date.now();
  const lean = Boolean(options?.leanHomepage);
  return {
    pages: cms.pages
      .filter((p) => p.status === 'published')
      .map((p) => ({
        id: p.id,
        titleEn: p.titleEn,
        titleBn: p.titleBn,
        slug: p.slug,
        slugBn: p.slugBn,
        descriptionEn: p.descriptionEn,
        contentEn: lean ? '' : p.contentEn,
        contentBn: lean ? '' : p.contentBn,
        featuredImage: p.featuredImage,
        featuredImageAlt: p.featuredImageAlt,
        category: p.category,
        templateId: p.templateId,
        seo: p.seo,
        updatedAt: p.updatedAt
      })),
    navigationLinks: cms.navigationLinks
      .filter((l) => l.active)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    heroBanners: cms.heroBanners
      .filter((b) => b.active && isWithinScheduleWindow(b.startAt, b.endAt, nowMs))
      .sort((a, b) => a.sortOrder - b.sortOrder),
    promotions: cms.promotions
      .filter((pr) => pr.active && isWithinScheduleWindow(pr.startAt, pr.endAt, nowMs))
      .sort((a, b) => a.sortOrder - b.sortOrder),
    support: cms.support,
    settings: cms.settings,
    redirects: (seoState?.technicalSeo?.redirects || [])
      .filter((r) => r.enabled)
      .map((r) => ({ fromPath: r.fromPath, toPath: r.toPath }))
  };
}

export function getMediaFolderFromCategory(cat?: string): CmsMediaFolder {
  switch (cat) {
    case 'Products':
    case 'Product Images':
      return 'Product Images';
    case 'Category Images':
      return 'Category Images';
    case 'Banners':
    case 'Hero Banners':
      return 'Hero Banners';
    case 'Promotional Images':
      return 'Promotional Images';
    case 'Blog Images':
      return 'Blog Images';
    case 'Policy Documents':
      return 'Policy Documents';
    default:
      return 'General Website Media';
  }
}
