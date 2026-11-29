import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Phone,
  MessageCircle,
  Mail,
  MapPin,
  Clock,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Globe,
  ShieldCheck
} from 'lucide-react';
import type { CmsPublicStorefrontPayload } from '../types/cms';
import { buildCanonicalUrlForPath, upsertRobotsMeta } from '../utils/seoHelper';

export type PublicCmsPageItem = CmsPublicStorefrontPayload['pages'][number];

interface CmsPublicPageViewProps {
  page: PublicCmsPageItem | null;
  unavailableSlug?: string;
  cmsPublic: CmsPublicStorefrontPayload | null;
  lang: 'en' | 'bn';
  onBackToHome: () => void;
  onNavigatePath: (path: string) => void;
}

function sanitizeClientHtml(html: string): string {
  if (!html) return '';
  let clean = html;
  clean = clean.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<(object|embed|applet|base|meta)[\s\S]*?>[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(
    /\b(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*\2/gi,
    '$1="#"'
  );
  return clean;
}

export const CmsPublicPageView: React.FC<CmsPublicPageViewProps> = ({
  page,
  unavailableSlug,
  cmsPublic,
  lang,
  onBackToHome,
  onNavigatePath
}) => {
  const support = cmsPublic?.support;
  const fallbackLang = cmsPublic?.settings?.fallbackLanguage || 'en';

  const [formState, setFormState] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
    website: '' // Honeypot
  });
  const [submitting, setSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const formLoadedAtRef = useRef<number>(Date.now());
  const idempotencyKeyRef = useRef<string>(
    `bx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'success' | 'error';
    text: string;
    submissionId?: string;
  } | null>(null);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  const updateFormField = (field: keyof typeof formState, value: string) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    idempotencyKeyRef.current = `bx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  };

  // Sync dynamic page SEO metadata to <head>
  useEffect(() => {
    const prevTitle = document.title;
    if (!page) {
      document.title =
        lang === 'bn' ? 'পৃষ্ঠাটি পাওয়া যায়নি | BanglaXpress' : 'Page Unavailable | BanglaXpress';
      upsertRobotsMeta('noindex, nofollow');
      return () => {
        document.title = prevTitle;
      };
    }
    const titleToUse =
      lang === 'bn'
        ? page.seo.seoTitleBn || page.titleBn || page.seo.seoTitleEn || page.titleEn
        : page.seo.seoTitleEn || page.titleEn;
    document.title = titleToUse;

    const descToUse =
      lang === 'bn'
        ? page.seo.metaDescriptionBn || page.seo.metaDescriptionEn || page.descriptionEn
        : page.seo.metaDescriptionEn || page.descriptionEn;

    const setMeta = (selector: string, attr: string, key: string, content: string) => {
      if (!content) return;
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const canonicalHref = page.seo.canonicalUrl
      ? page.seo.canonicalUrl.replace(/^https?:\/\/www\.banglaxpress\.store/i, 'https://banglaxpress.store')
      : buildCanonicalUrlForPath(page.slug);

    setMeta('meta[name="description"]', 'name', 'description', descToUse);
    setMeta(
      'meta[name="robots"]',
      'name',
      'robots',
      `${page.seo.robotsIndex || 'index'}, ${page.seo.robotsFollow || 'follow'}`
    );
    setMeta('meta[property="og:title"]', 'property', 'og:title', page.seo.ogTitle || titleToUse);
    setMeta(
      'meta[property="og:description"]',
      'property',
      'og:description',
      page.seo.ogDescription || descToUse
    );
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalHref);
    if (page.seo.ogImage) {
      setMeta('meta[property="og:image"]', 'property', 'og:image', page.seo.ogImage);
    }

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    return () => {
      document.title = prevTitle;
    };
  }, [page, lang]);

  if (!page) {
    return (
      <main className="flex-1 bg-gray-50/70 py-12 px-4">
        <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-gray-200 p-8 text-center shadow-xs space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black text-gray-900">
            {lang === 'bn' ? 'পৃষ্ঠাটি বর্তমানে উপলব্ধ নয়' : 'This Page Is Currently Unavailable'}
          </h1>
          <p className="text-sm text-gray-600">
            {unavailableSlug
              ? `The requested page (${unavailableSlug}) is either unpublished, archived, or no longer available.`
              : 'The page you are looking for is not published yet.'}
          </p>
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'bn' ? 'হোমপেজে ফিরে যান' : 'Back to Storefront'}</span>
          </button>
        </div>
      </main>
    );
  }

  const hasBnContent = Boolean(page.contentBn && page.contentBn.replace(/<[^>]+>/g, '').trim());
  const hasEnContent = Boolean(page.contentEn && page.contentEn.replace(/<[^>]+>/g, '').trim());
  const isUsingFallback =
    (lang === 'bn' && !hasBnContent && hasEnContent) ||
    (lang === 'en' && !hasEnContent && hasBnContent);

  const displayTitle =
    lang === 'bn'
      ? page.titleBn || (fallbackLang === 'en' ? page.titleEn : page.titleBn) || page.titleEn
      : page.titleEn || page.titleBn;

  const rawBodyHtml =
    lang === 'bn'
      ? hasBnContent
        ? page.contentBn
        : page.contentEn
      : hasEnContent
      ? page.contentEn
      : page.contentBn;

  const safeBodyHtml = sanitizeClientHtml(rawBodyHtml);

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href) return;
    if (href.startsWith('/') && !href.startsWith('/cms-media/') && !href.startsWith('/api/cms-media/')) {
      e.preventDefault();
      onNavigatePath(href);
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || submitting) return;

    const cleanName = formState.name.trim();
    const cleanPhone = formState.phone.trim();
    const cleanEmail = formState.email.trim();
    const cleanMessage = formState.message.trim();

    if (cleanName.length < 2) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter your full name (at least 2 characters).'
      });
      return;
    }

    const phoneDigits = cleanPhone.replace(/\D/g, '');
    const phoneFormatValid =
      /^[+]?[\d\s\-()]+$/.test(cleanPhone) &&
      (phoneDigits.startsWith('01')
        ? /^01[3-9]\d{8}$/.test(phoneDigits)
        : phoneDigits.startsWith('8801')
        ? /^8801[3-9]\d{8}$/.test(phoneDigits)
        : phoneDigits.length >= 7 && phoneDigits.length <= 15);

    if (!cleanPhone || !phoneFormatValid) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter a valid phone number (e.g., 01XXXXXXXXX or +8801XXXXXXXXX).'
      });
      return;
    }

    if (cleanEmail && !/^[^\s@<>()[\]\\,;:\s@"]+@[^\s@<>()[\]\\,;:\s@"]+\.[^\s@<>()[\]\\,;:\s@"]{2,}$/.test(cleanEmail)) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter a valid email address or leave it blank.'
      });
      return;
    }

    if (cleanMessage.length < 5) {
      setSubmitStatus({
        type: 'error',
        text: 'Please enter your message (at least 5 characters).'
      });
      return;
    }

    if (cleanMessage.length > 3000) {
      setSubmitStatus({
        type: 'error',
        text: 'Message is too long. Maximum length is 3,000 characters.'
      });
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);
    setSubmitStatus(null);
    try {
      const res = await fetch('/api/cms/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formState,
          formLoadedAt: formLoadedAtRef.current,
          idempotencyKey: idempotencyKeyRef.current
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok || json.emailDeliveryStatus !== 'sent') {
        const isClientValidationOrRateLimit =
          res.status === 400 || res.status === 409 || res.status === 429;
        setSubmitStatus({
          type: 'error',
          text:
            isClientValidationOrRateLimit && json.error
              ? json.error
              : 'Sorry! We could not send your message right now. Please try again or contact us through WhatsApp.',
          submissionId: json.submissionId
        });
        return;
      }

      setSubmitStatus({
        type: 'success',
        text:
          json.message ||
          'Thank you for contacting BanglaXpress! Your message has been submitted successfully. Our support team will get back to you soon.',
        submissionId: json.submissionId
      });
      setFormState({ name: '', email: '', phone: '', subject: '', message: '', website: '' });
      idempotencyKeyRef.current = `bx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      formLoadedAtRef.current = Date.now();
    } catch {
      setSubmitStatus({
        type: 'error',
        text: 'Sorry! We could not send your message right now. Please try again or contact us through WhatsApp.'
      });
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const isContactPage = page.templateId === 'contact_us' || page.slug === '/contact-us';
  const isFaqPage = page.templateId === 'faq' || page.slug === '/faq';
  const activeFaqs = (support?.faqs || []).filter((f) => f.active);

  const pageHeroBannerUrl =
    page.featuredImage?.trim() ||
    cmsPublic?.heroBanners?.find((b) => b.active && b.placement === 'homepage')?.desktopImageUrl ||
    '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp';
  const isH1HeroBanner =
    pageHeroBannerUrl.includes('BanglaXpress_H1') ||
    pageHeroBannerUrl.includes('banglaxpress.store__FB_Cover');
  const isLightCreamHeroBanner =
    pageHeroBannerUrl.includes('BanglaXpress_H2') ||
    pageHeroBannerUrl.includes('BanglaXpre_H3');

  return (
    <main className="flex-1 bg-gray-50/70 py-8 sm:py-12">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top Breadcrumb */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:text-rose-600 hover:border-rose-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Home'}</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] text-gray-500">
            <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-semibold text-gray-700">
              {page.category}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {new Date(page.updatedAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Main Article Card */}
        <article className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
          {pageHeroBannerUrl && (
            <div
              className={`w-full aspect-[1672/941] overflow-hidden relative border-b border-gray-100 ${
                isH1HeroBanner
                  ? 'bg-gradient-to-b from-white from-82% to-[#075e36] to-85%'
                  : isLightCreamHeroBanner
                  ? 'bg-[#fbfbf9]'
                  : 'bg-slate-50'
              }`}
            >
              <img
                src={pageHeroBannerUrl}
                alt={page.featuredImageAlt || displayTitle}
                className="w-full h-full object-contain object-center"
              />
            </div>
          )}

          <div className="p-6 sm:p-10 space-y-6">
            {isUsingFallback && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                <Globe className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'এই পৃষ্ঠার বাংলা অনুবাদ না থাকায় ডিফল্ট ইংরেজি ভার্সন দেখানো হচ্ছে।'
                    : 'Showing fallback language version while translation is being updated.'}
                </span>
              </div>
            )}

            <div className="border-b border-gray-100 pb-4">
              <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                {displayTitle}
              </h1>
              {page.descriptionEn && (
                <p className="text-sm text-gray-500 mt-2 leading-relaxed">{page.descriptionEn}</p>
              )}
            </div>

            <div
              onClick={handleContentClick}
              className="prose prose-sm sm:prose-base max-w-none text-gray-700 leading-relaxed space-y-4
                [&_h1]:text-2xl [&_h1]:font-black [&_h1]:text-gray-900 [&_h1]:mt-4 [&_h1]:mb-2
                [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-gray-900 [&_h2]:mt-6 [&_h2]:mb-2
                [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-gray-800 [&_h3]:mt-4 [&_h3]:mb-1.5
                [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5
                [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1.5
                [&_table]:w-full [&_table]:border-collapse [&_table]:my-4
                [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-bold
                [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs
                [&_a]:text-rose-600 [&_a]:font-semibold hover:[&_a]:underline
                [&_img]:rounded-xl [&_img]:max-w-full [&_img]:my-3"
              dangerouslySetInnerHTML={{ __html: safeBodyHtml }}
            />
          </div>
        </article>

        {/* Integrated Customer Support Cards + Contact Form */}
        {isContactPage && support && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
              <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <span>{lang === 'bn' ? 'কাস্টমার সাপোর্ট তথ্য' : 'Direct Support Channels'}</span>
              </h2>

              <div className="space-y-3 text-xs">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <Phone className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-gray-900">Hotline</p>
                    <a href={`tel:${support.phone}`} className="text-gray-600 hover:text-rose-600 font-mono">
                      {support.phone}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <MessageCircle className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-gray-900">WhatsApp Order &amp; Care</p>
                    <a
                      href={`https://wa.me/${support.whatsapp.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 font-mono hover:underline"
                    >
                      {support.whatsapp}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <Mail className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-gray-900">Support Email</p>
                    <a href={`mailto:${support.email}`} className="text-gray-600 hover:text-blue-600">
                      {support.email}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <MapPin className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-gray-900">Dhaka Office Address</p>
                    <p className="text-gray-600">
                      {lang === 'bn' ? support.addressBn || support.addressEn : support.addressEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <Clock className="w-4 h-4 text-purple-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-bold text-gray-900">Business Hours</p>
                    <p className="text-gray-600">
                      {lang === 'bn'
                        ? support.businessHoursBn || support.businessHoursEn
                        : support.businessHoursEn}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {support.contactFormEnabled && (
              <form
                onSubmit={handleContactSubmit}
                className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4 text-xs"
              >
                <h2 className="text-base font-black text-gray-900">
                  {lang === 'bn' ? 'সরাসরি বার্তা পাঠান' : 'Send Us a Message'}
                </h2>

                {/* Anti-spam honeypot field (hidden from human visitors) */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={formState.website}
                  onChange={(e) => setFormState({ ...formState, website: e.target.value })}
                  className="hidden"
                  aria-hidden="true"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={formState.name}
                      onChange={(e) => updateFormField('name', e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-hidden focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      value={formState.phone}
                      onChange={(e) => updateFormField('phone', e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-hidden focus:border-rose-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Email Address</label>
                    <input
                      type="email"
                      maxLength={160}
                      value={formState.email}
                      onChange={(e) => updateFormField('email', e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-hidden focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Subject</label>
                    <input
                      type="text"
                      maxLength={180}
                      value={formState.subject}
                      onChange={(e) => updateFormField('subject', e.target.value)}
                      placeholder="Order ID / Product inquiry"
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-hidden focus:border-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Message *</label>
                  <textarea
                    required
                    rows={4}
                    maxLength={3000}
                    value={formState.message}
                    onChange={(e) => updateFormField('message', e.target.value)}
                    placeholder="Write your question or request here..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl outline-hidden focus:border-rose-500 resize-y"
                  />
                </div>

                {submitStatus && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl flex items-start gap-2 font-semibold ${
                      submitStatus.type === 'success'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {submitStatus.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1">
                      <span>{submitStatus.text}</span>
                      {submitStatus.submissionId && submitStatus.type === 'success' && (
                        <p className="text-[11px] font-mono opacity-80">
                          Reference ID: {submitStatus.submissionId}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {submitting
                      ? 'Sending Message...'
                      : lang === 'bn'
                      ? 'বার্তা পাঠান'
                      : 'Submit Message'}
                  </span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Interactive FAQ Accordion */}
        {(isFaqPage || activeFaqs.length > 0) && isFaqPage && (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-xs space-y-3">
            <h2 className="text-lg font-black text-gray-900 mb-2">
              {lang === 'bn' ? 'সচরাচর জিজ্ঞাসিত প্রশ্নোত্তর' : 'Frequently Asked Questions'}
            </h2>
            {activeFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="border border-gray-200 rounded-xl overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-bold text-gray-900 hover:bg-gray-50 cursor-pointer"
                  >
                    <span>
                      {lang === 'bn' ? faq.questionBn || faq.questionEn : faq.questionEn}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-gray-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 text-xs sm:text-sm text-gray-600 border-t border-gray-100 bg-gray-50/50 leading-relaxed">
                      {lang === 'bn' ? faq.answerBn || faq.answerEn : faq.answerEn}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
};
