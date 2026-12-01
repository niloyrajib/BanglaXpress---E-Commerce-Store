import { ThemeConfig, DynamicSectionItem } from '../types';
import { STORE_SETTINGS, CATEGORIES } from './storeConfig';
import { buildDefaultFooterSocialLinks } from '../utils/footerSocialLinks';

export const DEFAULT_DYNAMIC_SECTIONS: DynamicSectionItem[] = [
  { id: 'sec-hero', type: 'hero', title: 'Hero Slider & Banners', enabled: true },
  { id: 'sec-trust', type: 'trustBadges', title: 'Trust Badges (৪টি সুবিধা ও গ্যারান্টি)', enabled: true },
  { id: 'sec-flash', type: 'flashDeals', title: 'Flash Deals & Countdown Timer', enabled: true },
  { id: 'sec-categories', type: 'categoriesSection', title: 'Category Icons Navigation Grid', enabled: true },
  { id: 'sec-catalog', type: 'catalogSection', title: 'Main Product Catalog & Filter', enabled: true },
  { id: 'sec-promo', type: 'promoBanner', title: 'Express Delivery Banner', enabled: true },
  { id: 'sec-reviews', type: 'reviewsSection', title: 'Customer Reviews & Feedback', enabled: true },
];

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  themeName: 'BanglaXpress Aurora Modern v2.4',
  lastSaved: 'Just now',
  
  announcementBar: {
    enabled: true,
    text: 'সারাদেশে ক্যাশ অন ডেলিভারি (ঢাকা ৬০৳, বাইরে ১২০৳) • দ্রুত ডেলিভারি',
    phoneText: 'হটলাইন',
    phone: STORE_SETTINGS.phone,
    whatsappText: 'WhatsApp অর্ডার',
    whatsapp: STORE_SETTINGS.whatsapp,
    bgColor: '#0f172a',
    textColor: '#cbd5e1'
  },

  header: {
    storeName: 'BanglaXpress',
    storeTagline: 'এক্সপ্রেস ই-কমার্স',
    logoUrl: '',
    sticky: true
  },

  hero: {
    enabled: true,
    autoplay: true,
    autoplaySpeed: 5,
    slides: [
      {
        id: 'slide-h1-banner',
        badge: 'BanglaXpress Official',
        title: 'BanglaXpress — Shop More, Live Better',
        subtitle: 'নির্ভরযোগ্য প্রতিটি পণ্য • দ্রুত ডেলিভারি সারা বাংলাদেশে • সেরা মানের নিশ্চিত পণ্য',
        priceText: '',
        regularPrice: '',
        discount: '',
        category: 'all',
        image: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
        bgGradient: 'from-white via-white to-emerald-900',
        buttonText: 'এখনই শপিং করুন',
        isFullBanner: true
      },
      {
        id: 'slide-h2-banner',
        badge: 'BanglaXpress',
        title: 'আপনার পছন্দ, আমাদের প্রতিশ্রুতি',
        subtitle: 'বিশ্বস্ত অনলাইন শপিং • সহজ অর্ডার • দ্রুত ডেলিভারি',
        priceText: '',
        regularPrice: '',
        discount: '',
        category: 'all',
        image: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
        bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
        buttonText: 'আজই শপ করুন',
        isFullBanner: true
      },
      {
        id: 'slide-h3-banner',
        badge: 'BanglaXpress',
        title: 'জীবন হোক আরও স্মার্ট, প্রতিটি মুহূর্ত হোক সহজ!',
        subtitle: 'Gadgets, Electronics, Home Appliances & Lifestyle Essentials — সবকিছু এক ঠিকানায়।',
        priceText: '',
        regularPrice: '',
        discount: '',
        category: 'all',
        image: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
        bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
        buttonText: 'এক্সপ্লোর করুন',
        isFullBanner: true
      }
    ]
  },

  trustBadges: {
    enabled: true,
    badges: [
      {
        id: 'b-1',
        title: 'সারা দেশে হোম ডেলিভারি',
        subtitle: 'ঢাকা ৬০৳ • অন্যান্য জেলা ১২০৳',
        iconName: 'truck'
      },
      {
        id: 'b-2',
        title: 'ক্যাশ অন ডেলিভারি',
        subtitle: 'পণ্য হাতে পেয়ে মূল্য পরিশোধ',
        iconName: 'shield'
      },
      {
        id: 'b-3',
        title: '৭ দিনের রিপ্লেসমেন্ট',
        subtitle: 'সমস্যা হলে দ্রুত পরিবর্তন সুবিধা',
        iconName: 'refresh'
      },
      {
        id: 'b-4',
        title: '২৪/৭ কাস্টমার সাপোর্ট',
        subtitle: 'হটলাইন ও হোয়াটসঅ্যাপে সার্বক্ষণিক সহায়তা',
        iconName: 'phone'
      }
    ]
  },

  flashDeals: {
    enabled: true,
    title: 'আজকের মেগা ফ্ল্যাশ ডিল',
    badgeText: 'সীমিত সময়ের অফার',
    dealHours: 12
  },

  categoriesSection: {
    enabled: true,
    title: 'পপুলার ক্যাটাগরি ব্রাউজ করুন',
    subtitle: 'আপনার পছন্দের পণ্যটি খুব সহজেই খুঁজে নিন',
    items: CATEGORIES
  },

  catalogSection: {
    title: 'সব কালেকশন ও ট্রেন্ডিং গ্যাজেট',
    subtitle: 'অরিজিনাল ব্র্যান্ড ওয়ারেন্টি সহ সেরা মূল্যে',
    columns: 3
  },

  promoBanner: {
    enabled: true,
    badge: '⚡ বিশেষ মেগা ধামাকা',
    title: 'অরিজিনাল গ্যাজেট কিনুন নিশ্চিন্তে',
    subtitle: 'ঢাকা সিটিতে ২৪ ঘণ্টায় এক্সপ্রেস ডেলিভারি এবং ফ্রি রিটার্ন গ্যারান্টি!',
    buttonText: 'অর্ডার ট্র্যাক করুন',
    buttonLink: 'tracking',
    bgGradient: 'from-rose-600 to-amber-600'
  },

  reviewsSection: {
    enabled: true,
    title: 'গ্রাহকদের সন্তুষ্টির রিভিউ',
    subtitle: 'হাজারো সন্তুষ্ট গ্রাহকের আসল অভিজ্ঞতা'
  },

  footer: {
    aboutText: 'BanglaXpress বাংলাদেশের অন্যতম নির্ভরযোগ্য গ্যাজেট ও লাইফস্টাইল অনলাইন স্টোর। আমরা শতভাগ অরিজিনাল পণ্য, দ্রুততম হোম ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা নিশ্চিত করি।',
    helpline: STORE_SETTINGS.phone,
    whatsapp: STORE_SETTINGS.whatsapp,
    email: STORE_SETTINGS.email,
    address: STORE_SETTINGS.address,
    copyrightText: '© 2026 BanglaXpress Inc. All Rights Reserved. Powered by BanglaXpress IT.',
    brandName: 'BanglaXpress',
    brandSuffix: '.store',
    logoUrl: '',
    logoStyle: 'badge',
    showLogo: true,
    socialLinks: buildDefaultFooterSocialLinks(),
    categoriesTitle: 'জনপ্রিয় ক্যাটাগরি',
    categoriesList: [
      { label: 'স্মার্টওয়াচ ও কলিং ওয়াচ (Smart Watches)', categoryName: 'Smart Watches' },
      { label: 'টিডব্লিউএস ও ব্লুটুথ ইয়ারবাডস (TWS Earbuds)', categoryName: 'Earbuds & Audio' },
      { label: 'ফাস্ট চার্জার ও পাওয়ার ব্যাংক (GaN Chargers)', categoryName: 'Power & Charging' },
      { label: 'প্রিমিয়াম বেসবল ক্যাপ (Men\'s Caps)', categoryName: "Men's Caps & Fashion" },
      { label: 'হোম ও কিচেন গ্যাজেট (Home Appliances)', categoryName: 'Home & Kitchen' },
      { label: 'গেমিং কিবোর্ড ও মাউস (Gaming Accessories)', categoryName: 'Computer & Gaming' }
    ],
    customerCareTitle: 'গ্রাহক সেবা ও পলিসি',
    customerCareItems: [
      { label: 'লাইভ অর্ডার ট্র্যাকিং (Track Order)', iconType: 'truck', actionType: 'track' },
      { label: '৭ দিনের রিটার্ন ও রিপ্লেসমেন্ট পলিসি', iconType: 'refresh', actionType: 'none' },
      { label: 'ওয়ারেন্টি দাবি করার নিয়মাবলী', iconType: 'shield', actionType: 'none' },
      { label: 'ডেলিভারি সময়সূচী (ঢাকা ২৪h, সারাদেশে ৪৮-৭২h)', iconType: 'clock', actionType: 'none' },
      { label: 'Shop Admin Panel', iconType: 'user', actionType: 'admin' }
    ],
    paymentTitle: 'পেমেন্ট মাধ্যমসমূহ',
    paymentMethods: [
      { name: 'Cash on Delivery', colorScheme: 'emerald' },
      { name: 'bKash বিকাশ', colorScheme: 'pink' },
      { name: 'Nagad নগদ', colorScheme: 'orange' },
      { name: 'Rocket রকেট', colorScheme: 'purple' },
      { name: 'Visa / Master', colorScheme: 'blue' }
    ],
    courierTitle: 'ডেলিভারি পার্টনার',
    couriersList: ['Steadfast Courier', 'Pathao Courier', 'RedX Express', 'Carry Bee'],
    legalLinks: [
      { label: 'প্রাইভেসি পলিসি', url: '#' },
      { label: 'রিটার্ন পলিসি', url: '#' }
    ]
  },

  styling: {
    primaryColor: '#e11d48', // rose-600
    accentColor: '#f59e0b',  // amber-500
    borderRadius: 'rounded-xl'
  },

  sectionsOrder: DEFAULT_DYNAMIC_SECTIONS,

  seo: {
    metaTitle: 'BanglaXpress - E-Commerce Store & Gadget Hub Bangladesh',
    metaDescription: 'A modern Bangladeshi e-commerce platform with Shopify-style admin dashboard, direct dropshipping import from AliExpress, 1688, Alibaba, CJ Dropshipping, and Taobao, vendor-wise payment methods, 1-click fast express checkout, no-code visual homepage theme customizer, bKash & Nagad payments, and inventory management.',
    metaKeywords: 'e-commerce bangladesh, smart watches bd, tws earbuds dhaka, online shopping bangladesh, cod dhaka, bkash payment ecommerce, dropshipping bd',
    author: 'BanglaXpress Inc.',
    canonicalUrl: 'https://banglaxpress.store',
    ogTitle: 'BanglaXpress - Premium Smart Gadgets & Lifestyle in Bangladesh',
    ogDescription: 'Shop verified gadgets with nationwide Cash on Delivery, official warranty, bKash/Nagad instant payment, and 24-48h express delivery across Bangladesh.',
    ogImage: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=1200&auto=format&fit=crop&q=80',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterCreator: '@banglaxpress',
    enableStructuredData: true,
    structuredDataType: 'OnlineStore',
    lastUpdated: '2026-03-30'
  }
};
