import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Link2, Share2 } from 'lucide-react';
import { Product } from '../types';
import { generateProductUrl, getStoreBaseUrl } from '../utils/productUrl';
import { getProductTitle, Language } from '../utils/translations';

export interface ProductSharePayload {
  canonicalUrl: string;
  productTitle: string;
  formattedPrice: string;
  emailHref: string;
  twitterHref: string;
  facebookHref: string;
  linkedinHref: string;
  whatsappHref: string;
  nativeShareText: string;
}

/**
 * Resolves the canonical URL for the currently viewed product.
 * Always prioritizes valid non-hash canonical URLs and falls back to clean dynamic route generation.
 */
export function resolveCanonicalProductUrl(product: Product): string {
  const candidates = [product.seo?.url, product.url];
  for (const candidate of candidates) {
    const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
    if (!trimmed || trimmed.includes('#')) continue;
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith('/')) {
      return `${getStoreBaseUrl()}${trimmed}`;
    }
  }
  return generateProductUrl(product.category, product.slug || product.name);
}

/**
 * Dynamically constructs encoded share URLs and localized messages for all 5 supported platforms.
 */
export function buildProductSharePayload(
  product: Product,
  currentPrice: number,
  lang: Language | string = 'bn'
): ProductSharePayload {
  const canonicalUrl = resolveCanonicalProductUrl(product);
  const productTitle = (getProductTitle(product, lang) || product.name || 'BanglaXpress Product').trim();
  const safePrice = Number.isFinite(currentPrice) ? currentPrice : product.price;
  const formattedPrice = `৳${safePrice.toLocaleString('en-US')}`;

  const isEn = lang === 'en';

  const emailSubject = isEn
    ? `Check out ${productTitle} on BanglaXpress`
    : `BanglaXpress-এ দেখুন: ${productTitle}`;

  const emailBody = isEn
    ? `Hi,\n\nI found "${productTitle}" (${formattedPrice}) on BanglaXpress and thought you might like it! Authentic products with fast Cash on Delivery across Bangladesh.\n\nView product: ${canonicalUrl}`
    : `হ্যালো,\n\nBanglaXpress-এ "${productTitle}" (${formattedPrice}) পণ্যটি আমার খুব পছন্দ হয়েছে—আপনিও দেখতে পারেন! সারা বাংলাদেশে দ্রুত ক্যাশ অন ডেলিভারি সুবিধা রয়েছে।\n\nপণ্যের লিংক: ${canonicalUrl}`;

  const twitterText = isEn
    ? `${productTitle} (${formattedPrice}) on BanglaXpress`
    : `${productTitle} (${formattedPrice}) — BanglaXpress`;

  const whatsappText = isEn
    ? `Check out ${productTitle} (${formattedPrice}) on BanglaXpress:\n${canonicalUrl}`
    : `BanglaXpress-এ দেখুন ${productTitle} (${formattedPrice}):\n${canonicalUrl}`;

  const nativeShareText = isEn
    ? `${productTitle} — ${formattedPrice} on BanglaXpress`
    : `${productTitle} — ${formattedPrice} (BanglaXpress)`;

  const encodedUrl = encodeURIComponent(canonicalUrl);

  return {
    canonicalUrl,
    productTitle,
    formattedPrice,
    emailHref: `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`,
    twitterHref: `https://x.com/intent/tweet?text=${encodeURIComponent(twitterText)}&url=${encodedUrl}`,
    facebookHref: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    linkedinHref: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    whatsappHref: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    nativeShareText
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }
  return false;
}

interface ProductSocialShareProps {
  product: Product;
  currentPrice: number;
  lang?: Language;
}

export const ProductSocialShare: React.FC<ProductSocialShareProps> = ({
  product,
  currentPrice,
  lang = 'bn'
}) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [isMobileNativeShare, setIsMobileNativeShare] = useState(false);
  const [showSocialFallback, setShowSocialFallback] = useState(false);

  const shareData = useMemo(
    () => buildProductSharePayload(product, currentPrice, lang),
    [product, currentPrice, lang]
  );

  // Use OS native share sheet on supported mobile/tablet touch devices, keeping 5 direct social icons on desktop & unsupported browsers
  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    const hasWebShare = typeof navigator.share === 'function';
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent || ''
    );
    setIsMobileNativeShare(Boolean(hasWebShare && (isCoarsePointer || isMobileUa)));
  }, []);

  // Reset feedback when navigating between different products
  useEffect(() => {
    setCopied(false);
    setCopyError(false);
  }, [product.id, shareData.canonicalUrl]);

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(shareData.canonicalUrl);
    if (ok) {
      setCopyError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } else {
      setCopyError(true);
      setTimeout(() => setCopyError(false), 3000);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setShowSocialFallback(true);
      return;
    }
    try {
      await navigator.share({
        title: shareData.productTitle,
        text: shareData.nativeShareText,
        url: shareData.canonicalUrl
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      // If browser blocks/fails native share (not user-cancelled), show standard buttons seamlessly
      if (name !== 'AbortError') {
        setShowSocialFallback(true);
      }
    }
  };

  const isEn = lang === 'en';
  const shareLabel = isEn ? 'Share:' : 'শেয়ার:';
  const copySuccessText = isEn
    ? 'Product link copied successfully'
    : 'পণ্যের লিংক সফলভাবে কপি হয়েছে';
  const copyFailedText = isEn
    ? 'Unable to copy link automatically'
    : 'লিংক কপি করা যায়নি';

  const socialButtons = [
    {
      id: 'email',
      label: isEn ? 'Share via Email' : 'ইমেইলে শেয়ার করুন',
      href: shareData.emailHref,
      external: false,
      bgClass: 'bg-[#1e88e5] hover:bg-[#1565c0]',
      icon: (
        <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z" />
        </svg>
      )
    },
    {
      id: 'twitter',
      label: isEn ? 'Share on X (Twitter)' : 'X (Twitter)-এ শেয়ার করুন',
      href: shareData.twitterHref,
      external: true,
      bgClass: 'bg-[#0f1419] hover:bg-black',
      icon: (
        <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      )
    },
    {
      id: 'facebook',
      label: isEn ? 'Share on Facebook' : 'Facebook-এ শেয়ার করুন',
      href: shareData.facebookHref,
      external: true,
      bgClass: 'bg-[#1877f2] hover:bg-[#0d65d9]',
      icon: (
        <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M13.5 21v-7.5h2.5l.375-3H13.5V8.625c0-.87.242-1.463 1.49-1.463h1.592V4.477A21.2 21.2 0 0 0 14.26 4.35c-2.297 0-3.87 1.402-3.87 3.977V10.5H7.8v3h2.59V21h3.11Z" />
        </svg>
      )
    },
    {
      id: 'linkedin',
      label: isEn ? 'Share on LinkedIn' : 'LinkedIn-এ শেয়ার করুন',
      href: shareData.linkedinHref,
      external: true,
      bgClass: 'bg-[#0a66c2] hover:bg-[#004182]',
      icon: (
        <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.37 8.22 13.48 9.2 13.02 9.93V8.5H9.65C9.7 9.48 9.65 19.5 9.65 19.5H13.02V13.36C13.02 13.02 13.05 12.69 13.15 12.45C13.42 11.78 14.03 11.09 15.07 11.09C16.41 11.09 17.06 12.11 17.06 13.6V19.5H20.44V13.02Z" />
        </svg>
      )
    },
    {
      id: 'whatsapp',
      label: isEn ? 'Share on WhatsApp' : 'WhatsApp-এ শেয়ার করুন',
      href: shareData.whatsappHref,
      external: true,
      bgClass: 'bg-[#25a244] hover:bg-[#1e8537]',
      icon: (
        <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
        </svg>
      )
    }
  ];

  const showIndividualPlatforms = !isMobileNativeShare || showSocialFallback;

  return (
    <section
      aria-label={isEn ? 'Product Social Sharing' : 'পণ্য সামাজিক শেয়ারিং'}
      className="pt-4 border-t border-gray-100 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs sm:text-sm font-medium text-gray-500 shrink-0">
          {shareLabel}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {/* Supported Mobile Web Share API Trigger */}
          {isMobileNativeShare && (
            <>
              <button
                type="button"
                onClick={handleNativeShare}
                className="h-9 px-3.5 rounded-[4px] bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all duration-150 hover:-translate-y-0.5 active:scale-95 cursor-pointer"
                aria-label={isEn ? 'Share via device menu' : 'ডিভাইসের মাধ্যমে শেয়ার করুন'}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isEn ? 'Share' : 'শেয়ার করুন'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSocialFallback((prev) => !prev)}
                className="h-9 px-2.5 rounded-[4px] border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                aria-expanded={showSocialFallback}
                aria-label={isEn ? 'Toggle social share icons' : 'সোশ্যাল শেয়ার অপশন দেখুন'}
              >
                <span>{isEn ? 'Apps' : 'অ্যাপ'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    showSocialFallback ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </>
          )}

          {/* Horizontal 5 Platform Square Icon Buttons + Copy Product Link */}
          {showIndividualPlatforms && (
            <div className="flex flex-wrap items-center gap-2">
              {socialButtons.map((btn) => (
                <a
                  key={btn.id}
                  href={btn.href}
                  {...(btn.external
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                  aria-label={btn.label}
                  title={btn.label}
                  data-share-platform={btn.id}
                  className={`w-9 h-9 sm:w-8 sm:h-8 rounded-[4px] text-white flex items-center justify-center shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900 active:scale-95 ${btn.bgClass}`}
                >
                  {btn.icon}
                </a>
              ))}
            </div>
          )}

          {/* Compact Copy Product Link Button */}
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label={isEn ? 'Copy product link' : 'পণ্যের লিংক কপি করুন'}
            title={isEn ? 'Copy product link' : 'পণ্যের লিংক কপি করুন'}
            data-share-action="copy-link"
            className={`w-9 h-9 sm:w-8 sm:h-8 rounded-[4px] border flex items-center justify-center transition-all duration-150 hover:-translate-y-0.5 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900 ${
              copied
                ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                : 'bg-gray-100 hover:bg-gray-200 border-gray-200 text-gray-700'
            }`}
          >
            {copied ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Confirmation Message */}
      {(copied || copyError) && (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs font-semibold flex items-center justify-end gap-1.5 animate-in fade-in duration-150 ${
            copied ? 'text-emerald-700' : 'text-rose-600'
          }`}
        >
          {copied && <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{copied ? copySuccessText : copyFailedText}</span>
        </p>
      )}
    </section>
  );
};
