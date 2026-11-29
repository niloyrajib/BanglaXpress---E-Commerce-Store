import type { CmsNavigationLink, CmsPageSeo, CmsPublicStorefrontPayload } from '../types/cms';

const NOW_ISO = '2026-11-21T00:00:00.000Z';

const makeSeo = (titleEn: string, descriptionEn: string, slug: string): CmsPageSeo => ({
  seoTitleEn: `${titleEn} | BanglaXpress`,
  seoTitleBn: `${titleEn} | BanglaXpress`,
  metaDescriptionEn: descriptionEn,
  metaDescriptionBn: descriptionEn,
  focusKeyword: titleEn.toLowerCase(),
  canonicalUrl: `https://banglaxpress.store${slug}`,
  robotsIndex: 'index',
  robotsFollow: 'follow',
  ogTitle: `${titleEn} | BanglaXpress`,
  ogDescription: descriptionEn,
  ogImage: '',
  imageAltText: titleEn
});

const makeNav = (
  id: string,
  menuLocation: CmsNavigationLink['menuLocation'],
  labelEn: string,
  labelBn: string,
  url: string,
  sortOrder: number
): CmsNavigationLink => ({
  id,
  menuLocation,
  labelEn,
  labelBn,
  url,
  linkType: 'internal',
  parentId: null,
  displayPosition: menuLocation,
  sortOrder,
  openInNewTab: false,
  active: true,
  createdAt: NOW_ISO,
  updatedAt: NOW_ISO
});

/**
 * Fallback public CMS payload used immediately on first render (and if static hosting
 * is previewed without the Node.js Express backend). Whenever `/api/cms/public` returns
 * live JSON from the Express backend, it replaces this fallback seamlessly.
 */
export const DEFAULT_CMS_PUBLIC_FALLBACK: CmsPublicStorefrontPayload = {
  pages: [
    {
      id: 'cms-page-contact',
      titleEn: 'Contact Us',
      titleBn: 'যোগাযোগ করুন',
      slug: '/contact-us',
      descriptionEn: 'Customer hotline, WhatsApp, Dhaka office address, support hours & inquiry form.',
      contentEn:
        '<h1>Contact Us</h1><p>Our customer support team is available Saturday–Thursday (9:00 AM – 10:00 PM) and ready to assist with orders, delivery tracking, and product questions.</p>',
      contentBn:
        '<h1>যোগাযোগ করুন</h1><p>অর্ডার, ডেলিভারি ট্র্যাকিং বা পণ্য সংক্রান্ত যেকোনো প্রশ্নে শনিবার থেকে বৃহস্পতিবার সকাল ৯টা থেকে রাত ১০টা পর্যন্ত আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'Contact BanglaXpress Support',
      category: 'Support',
      templateId: 'contact_us',
      seo: makeSeo(
        'Contact Us',
        'Reach BanglaXpress support via hotline, WhatsApp, or email for fast assistance.',
        '/contact-us'
      ),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-about',
      titleEn: 'About Us',
      titleBn: 'আমাদের সম্পর্কে',
      slug: '/about-us',
      descriptionEn: 'Learn about BanglaXpress, Bangladesh’s trusted gadget & lifestyle e-commerce store.',
      contentEn:
        '<h1>About BanglaXpress</h1><p>BanglaXpress is one of Bangladesh’s trusted online destinations for 100% authentic smart watches, TWS earbuds, GaN chargers, men’s caps, and lifestyle gadgets with fast nationwide Cash on Delivery.</p>',
      contentBn:
        '<h1>BanglaXpress সম্পর্কে</h1><p>BanglaXpress বাংলাদেশের অন্যতম বিশ্বস্ত অনলাইন গ্যাজেট ও লাইফস্টাইল শপ। আমরা ১০০% অরিজিনাল পণ্য ও দ্রুততম ক্যাশ অন ডেলিভারি নিশ্চিত করি।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'About BanglaXpress',
      category: 'Company',
      templateId: 'about_us',
      seo: makeSeo('About Us', 'About BanglaXpress Bangladesh e-commerce store.', '/about-us'),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-faq',
      titleEn: 'Frequently Asked Questions',
      titleBn: 'সচরাচর জিজ্ঞাসা (FAQ)',
      slug: '/faq',
      descriptionEn: 'Answers to common questions about delivery, Cash on Delivery, returns, and warranty.',
      contentEn:
        '<h1>Frequently Asked Questions</h1><p>Find quick answers about Cash on Delivery, bKash/Nagad payments, courier tracking, and 7-day replacement support below.</p>',
      contentBn:
        '<h1>সচরাচর জিজ্ঞাসা (FAQ)</h1><p>ক্যাশ অন ডেলিভারি, বিকাশ/নগদ পেমেন্ট, কুরিয়ার ট্র্যাকিং ও ৭ দিনের রিপ্লেসমেন্ট সুবিধা সম্পর্কে সাধারণ প্রশ্নোত্তর দেখুন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      featuredImageAlt: 'BanglaXpress FAQ',
      category: 'Support',
      templateId: 'faq',
      seo: makeSeo('FAQ', 'Frequently asked questions for BanglaXpress customers.', '/faq'),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-return',
      titleEn: 'Return & Refund Policy',
      titleBn: 'রিটার্ন ও রিফান্ড পলিসি',
      slug: '/return-policy',
      descriptionEn: '7-day hassle-free return, replacement, and refund policy at BanglaXpress.',
      contentEn:
        '<h1>Return &amp; Refund Policy</h1><p>We offer a 7-day hassle-free return and replacement guarantee if any product arrives damaged, defective, or different from described.</p><ul><li>Keep the product unused with original box and accessories.</li><li>Notify support within 7 days of delivery with your Order ID.</li><li>Refunds via bKash/Nagad/Bank are processed within 3–5 business days after QC.</li></ul>',
      contentBn:
        '<h1>রিটার্ন ও রিফান্ড পলিসি</h1><p>পণ্য ক্ষতিগ্রস্ত, ত্রুটিপূর্ণ বা বিবরণের সাথে অমিল হলে ডেলিভারির ৭ দিনের মধ্যে সহজ রিটার্ন ও রিপ্লেসমেন্ট সুবিধা পাবেন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      featuredImageAlt: 'Return & Refund Policy',
      category: 'Policies',
      templateId: 'return_policy',
      seo: makeSeo('Return & Refund Policy', '7-day return and refund guarantee.', '/return-policy'),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-privacy',
      titleEn: 'Privacy Policy',
      titleBn: 'প্রাইভেসি পলিসি',
      slug: '/privacy-policy',
      descriptionEn: 'How BanglaXpress collects, uses, and protects your personal order data.',
      contentEn:
        '<h1>Privacy Policy</h1><p>BanglaXpress respects your privacy and uses your name, phone number, and delivery address strictly to fulfill orders, dispatch couriers, and provide customer support.</p>',
      contentBn:
        '<h1>প্রাইভেসি পলিসি</h1><p>BanglaXpress আপনার ব্যক্তিগত তথ্যের নিরাপত্তা নিশ্চিত করে এবং শুধুমাত্র অর্ডার ডেলিভারি ও কাস্টমার সাপোর্টের কাজে ব্যবহার করে।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      featuredImageAlt: 'Privacy Policy',
      category: 'Policies',
      templateId: 'privacy_policy',
      seo: makeSeo('Privacy Policy', 'BanglaXpress customer privacy policy.', '/privacy-policy'),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-terms',
      titleEn: 'Terms & Conditions',
      titleBn: 'শর্তাবলী (Terms & Conditions)',
      slug: '/terms-and-conditions',
      descriptionEn: 'Terms of ordering, pricing, delivery, and warranty at BanglaXpress.',
      contentEn:
        '<h1>Terms &amp; Conditions</h1><p>By placing an order on BanglaXpress (https://banglaxpress.store), you agree to provide accurate delivery details and review products upon delivery.</p>',
      contentBn:
        '<h1>শর্তাবলী (Terms &amp; Conditions)</h1><p>BanglaXpress থেকে অর্ডার করার মাধ্যমে আপনি সঠিক ডেলিভারি তথ্য প্রদান এবং আমাদের রিটার্ন ও ওয়ারেন্টি শর্তাবলীতে সম্মতি প্রদান করছেন।</p>',
      featuredImage: '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      featuredImageAlt: 'Terms & Conditions',
      category: 'Policies',
      templateId: 'terms',
      seo: makeSeo('Terms & Conditions', 'BanglaXpress terms and conditions.', '/terms-and-conditions'),
      updatedAt: NOW_ISO
    },
    {
      id: 'cms-page-delivery',
      titleEn: 'Delivery & Shipping Guide',
      titleBn: 'ডেলিভারি ও শিপিং গাইড',
      slug: '/delivery-guide',
      descriptionEn: 'Dhaka 24–48h and nationwide 48–72h courier shipping rates & delivery schedule.',
      contentEn:
        '<h1>Delivery &amp; Shipping Guide</h1><p>Inside Dhaka City: ৳60 (24–48 hours). Outside Dhaka (all 64 districts): ৳120 (48–72 hours). Free delivery on orders above ৳3,000.</p>',
      contentBn:
        '<h1>ডেলিভারি ও শিপিং গাইড</h1><p>ঢাকা সিটির ভেতরে ৬০ টাকা (২৪–৪৮ ঘণ্টা) এবং ঢাকার বাইরে সারাদেশে ১২০ টাকা (৪৮–৭২ ঘণ্টা)। ৩,০০০ টাকার বেশি অর্ডারে ফ্রি ডেলিভারি।</p>',
      featuredImage: '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      featuredImageAlt: 'Delivery & Shipping Guide',
      category: 'Policies',
      templateId: 'delivery_policy',
      seo: makeSeo('Delivery & Shipping Guide', 'Nationwide Bangladesh delivery guide.', '/delivery-guide'),
      updatedAt: NOW_ISO
    }
  ],
  navigationLinks: [
    makeNav('nav-fs-1', 'footer_support', 'Contact Us', 'যোগাযোগ করুন', '/contact-us', 1),
    makeNav('nav-fs-2', 'footer_support', 'About Us', 'আমাদের সম্পর্কে', '/about-us', 2),
    makeNav('nav-fs-3', 'footer_support', 'Frequently Asked Questions', 'সচরাচর জিজ্ঞাসা (FAQ)', '/faq', 3),
    makeNav('nav-fs-4', 'footer_support', 'Track My Order', 'অর্ডার ট্র্যাক করুন', '#track-order', 4),
    makeNav('nav-fs-5', 'footer_support', 'Help Center', 'হেল্প সেন্টার', '/delivery-guide', 5),
    makeNav('nav-fp-1', 'footer_policies', 'Return & Refund Policy', 'রিটার্ন ও রিফান্ড পলিসি', '/return-policy', 6),
    makeNav('nav-fp-2', 'footer_policies', 'Privacy Policy', 'প্রাইভেসি পলিসি', '/privacy-policy', 7),
    makeNav('nav-fp-3', 'footer_policies', 'Terms & Conditions', 'শর্তাবলী', '/terms-and-conditions', 8),
    makeNav('nav-fp-4', 'footer_policies', 'Delivery & Shipping Guide', 'ডেলিভারি ও শিপিং গাইড', '/delivery-guide', 9)
  ],
  heroBanners: [],
  promotions: [],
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
        questionEn: 'What is your return & replacement policy?',
        questionBn: 'রিটার্ন ও রিপ্লেসমেন্ট পলিসি কী?',
        answerEn:
          'If a product arrives damaged or defective, notify support within 7 days for an instant replacement or full refund.',
        answerBn:
          'পণ্য ডেলিভারির ৭ দিনের মধ্যে কোনো ত্রুটি থাকলে তাৎক্ষণিক রিপ্লেসমেন্ট বা সম্পূর্ণ রিফান্ড সুবিধা পাবেন।',
        category: 'Returns',
        active: true,
        sortOrder: 2
      }
    ],
    updatedAt: NOW_ISO
  },
  settings: {
    defaultLanguage: 'bn',
    fallbackLanguage: 'en',
    enableScheduledPublishing: true,
    sanitizeHtmlStrict: true,
    autoCreate301OnSlugChange: true,
    updatedAt: NOW_ISO
  },
  redirects: []
};
