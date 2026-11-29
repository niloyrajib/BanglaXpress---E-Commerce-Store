import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Zap, ShoppingCart, ArrowRight, Shield, Truck } from 'lucide-react';
import { STORE_SETTINGS } from '../../data/storeConfig';
import { ThemeConfig, Category } from '../../types';
import type { CmsHeroBanner } from '../../types/cms';
import { TRANSLATIONS } from '../../utils/translations';
import { getWebpPngFallbackUrl, normalizeStoreImageUrl } from '../../utils/imageFallback';

interface HeroBannerProps {
  onShopNow: () => void;
  onSelectCategory: (cat: string) => void;
  heroConfig?: ThemeConfig['hero'];
  cmsBanners?: CmsHeroBanner[];
  onNavigateCmsPath?: (path: string) => void;
  categories?: Category[];
  lang?: 'en' | 'bn';
}

const H1_BANNER_URL = '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp';
const H2_BANNER_URL = '/assets/aistudio/BanglaXpress_H2_a22bb796.webp';
const H3_BANNER_URL = '/assets/aistudio/BanglaXpre_H3_07ff195f.webp';
const GADGETS_CATEGORY_LOGO_URL = '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.webp';

const SLIDES_BN = [
  {
    id: 'slide-h1-banner',
    badge: 'BanglaXpress Official',
    title: 'BanglaXpress — Shop More, Live Better',
    subtitle: 'নির্ভরযোগ্য প্রতিটি পণ্য • দ্রুত ডেলিভারি সারা বাংলাদেশে • সেরা মানের নিশ্চিত পণ্য',
    priceText: '',
    regularPrice: '',
    discount: '',
    category: 'all',
    image: H1_BANNER_URL,
    bgGradient: 'from-white via-white to-emerald-900',
    accentColor: 'bg-emerald-600',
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
    image: H2_BANNER_URL,
    bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
    accentColor: 'bg-rose-600',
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
    image: H3_BANNER_URL,
    bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
    accentColor: 'bg-rose-600',
    isFullBanner: true
  }
];

const SLIDES_EN = [
  {
    id: 'slide-h1-banner',
    badge: 'BanglaXpress Official',
    title: 'BanglaXpress — Shop More, Live Better',
    subtitle: 'Authentic Products • Fast Delivery Across Bangladesh • Best Quality Guaranteed',
    priceText: '',
    regularPrice: '',
    discount: '',
    category: 'all',
    image: H1_BANNER_URL,
    bgGradient: 'from-white via-white to-emerald-900',
    accentColor: 'bg-emerald-600',
    isFullBanner: true
  },
  {
    id: 'slide-h2-banner',
    badge: 'BanglaXpress',
    title: 'Your Choice, Our Commitment',
    subtitle: 'Trusted Online Shopping • Easy Ordering • Fast Delivery',
    priceText: '',
    regularPrice: '',
    discount: '',
    category: 'all',
    image: H2_BANNER_URL,
    bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
    accentColor: 'bg-rose-600',
    isFullBanner: true
  },
  {
    id: 'slide-h3-banner',
    badge: 'BanglaXpress',
    title: 'Make Life Smarter, Every Moment Easier!',
    subtitle: 'Gadgets, Electronics, Home Appliances & Lifestyle Essentials — All in One Place.',
    priceText: '',
    regularPrice: '',
    discount: '',
    category: 'all',
    image: H3_BANNER_URL,
    bgGradient: 'from-[#fbfbf9] via-white to-[#f6f3ea]',
    accentColor: 'bg-rose-600',
    isFullBanner: true
  }
];

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onShopNow,
  onSelectCategory,
  heroConfig,
  cmsBanners,
  onNavigateCmsPath,
  categories = [],
  lang = 'bn'
}) => {
  const t = TRANSLATIONS[lang];
  const defaultSlides = lang === 'en' ? SLIDES_EN : SLIDES_BN;
  const activeCmsHomepageBanners = (cmsBanners || [])
    .filter((b) => b.active && b.placement === 'homepage')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const slides =
    activeCmsHomepageBanners.length > 0
      ? activeCmsHomepageBanners.map((b) => ({
          id: b.id,
          badge: b.badge || 'BanglaXpress Official',
          title: lang === 'en' ? b.titleEn : b.titleBn || b.titleEn,
          subtitle: lang === 'en' ? b.subtitleEn : b.subtitleBn || b.subtitleEn,
          priceText: '',
          regularPrice: '',
          discount: '',
          category: 'all',
          image: b.desktopImageUrl,
          mobileImage: b.mobileImageUrl || b.desktopImageUrl,
          buttonText: lang === 'en' ? b.ctaTextEn : b.ctaTextBn || b.ctaTextEn,
          ctaUrl: b.ctaUrl,
          bgGradient: 'from-white via-white to-emerald-900',
          accentColor: b.badgeColor || 'bg-rose-600',
          isFullBanner: true
        }))
      : heroConfig?.slides && heroConfig.slides.length > 0
      ? heroConfig.slides
      : defaultSlides;
  const [currentSlide, setCurrentSlide] = useState(0);
  const [gadgetsImgError, setGadgetsImgError] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});

  const handleHeroImgError = (
    e: React.SyntheticEvent<HTMLImageElement>,
    slideKey: string
  ) => {
    const img = e.currentTarget;
    const currentSrc = img.getAttribute('src') || img.src || '';
    const pngFallback = getWebpPngFallbackUrl(currentSrc);
    if (pngFallback && !img.dataset.bxPngTried) {
      img.dataset.bxPngTried = '1';
      img.src = pngFallback;
      return;
    }
    setFailedSlides((prev) => ({ ...prev, [slideKey]: true }));
  };

  const gadgetsTargetCategory =
    categories.find((c) => {
      const n = c.name.toLowerCase();
      return n === 'gadgets & electric accessories' || (n.includes('gadget') && n.includes('electr'));
    })?.name ||
    categories.find((c) => c.name.toLowerCase().includes('gadget'))?.name ||
    categories[0]?.name ||
    'all';

  useEffect(() => {
    if (heroConfig && !heroConfig.enabled) return;
    if (heroConfig && heroConfig.autoplay === false) return;
    const intervalMs = (heroConfig?.autoplaySpeed || 5.5) * 1000;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [slides.length, heroConfig?.enabled, heroConfig?.autoplay, heroConfig?.autoplaySpeed]);

  if (heroConfig && !heroConfig.enabled) {
    return null;
  }

  const slide = slides[currentSlide] || slides[0];
  const isGreenFooterBanner =
    slide.image === H1_BANNER_URL ||
    slide.image?.includes('BanglaXpress_H1') ||
    slide.image?.includes('banglaxpress.store__FB_Cover');
  const isFbCoverSlide = slide.image?.includes('banglaxpress.store__FB_Cover');
  const isH2BannerSlide =
    slide.image === H2_BANNER_URL ||
    slide.image?.includes('BanglaXpress_H2');
  const isH3BannerSlide =
    slide.image === H3_BANNER_URL ||
    slide.image?.includes('BanglaXpre_H3');
  const isFullBannerSlide =
    Boolean((slide as { isFullBanner?: boolean }).isFullBanner) ||
    isGreenFooterBanner ||
    isH2BannerSlide ||
    isH3BannerSlide;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
      <h1 className="sr-only">
        {slide?.title || 'BanglaXpress — Smart Gadgets, Electronics & Lifestyle E-Commerce Store in Bangladesh'}
      </h1>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        
        {/* Main Hero Slider (8 cols) */}
        <div
          className={`lg:col-span-8 relative rounded-2xl overflow-hidden flex items-center justify-center shadow-lg group/slider ${
            isGreenFooterBanner
              ? `${
                  isFbCoverSlide ? 'aspect-[1942/809]' : 'aspect-[1672/941]'
                } sm:aspect-auto sm:min-h-[340px] lg:min-h-[360px] bg-gradient-to-b from-white from-82% to-[#075e36] to-85% border border-slate-200/80`
              : isFullBannerSlide
              ? 'aspect-[1672/941] sm:aspect-auto sm:min-h-[340px] lg:min-h-[360px] bg-[#fbfbf9] border border-slate-200/80'
              : 'min-h-[360px] sm:min-h-[420px]'
          }`}
        >
          {isFullBannerSlide && !failedSlides[`${slide.id}-${slide.image}`] ? (
            <button
              type="button"
              onClick={() => {
                const ctaUrl = (slide as { ctaUrl?: string }).ctaUrl;
                if (ctaUrl && ctaUrl !== '/' && onNavigateCmsPath) {
                  onNavigateCmsPath(ctaUrl);
                } else {
                  onShopNow();
                }
              }}
              className="relative z-10 w-full h-full flex items-center justify-center cursor-pointer focus:outline-none"
              aria-label={slide.title || 'BanglaXpress Official Banner'}
            >
              {(slide as { mobileImage?: string }).mobileImage &&
              (slide as { mobileImage?: string }).mobileImage !== slide.image ? (
                <>
                  <img
                    src={normalizeStoreImageUrl(slide.image)}
                    alt={slide.title || 'BanglaXpress — Shop More, Live Better'}
                    width={1280}
                    height={720}
                    referrerPolicy="no-referrer"
                    decoding={currentSlide === 0 ? 'sync' : 'async'}
                    fetchPriority={currentSlide === 0 ? 'high' : 'auto'}
                    loading="eager"
                    onError={(e) => handleHeroImgError(e, `${slide.id}-${slide.image}`)}
                    className="hidden md:block w-full h-full object-contain object-center transition-transform duration-500 group-hover/slider:scale-[1.01]"
                  />
                  <img
                    src={normalizeStoreImageUrl((slide as { mobileImage?: string }).mobileImage)}
                    alt={slide.title || 'BanglaXpress — Shop More, Live Better'}
                    width={1280}
                    height={720}
                    referrerPolicy="no-referrer"
                    decoding={currentSlide === 0 ? 'sync' : 'async'}
                    fetchPriority={currentSlide === 0 ? 'high' : 'auto'}
                    loading="eager"
                    onError={(e) => handleHeroImgError(e, `${slide.id}-${slide.image}`)}
                    className="md:hidden w-full h-full object-contain object-center transition-transform duration-500 group-hover/slider:scale-[1.01]"
                  />
                </>
              ) : (
                <img
                  src={normalizeStoreImageUrl(slide.image)}
                  alt={slide.title || 'BanglaXpress — Shop More, Live Better'}
                  width={1280}
                  height={720}
                  referrerPolicy="no-referrer"
                  decoding={currentSlide === 0 ? 'sync' : 'async'}
                  fetchPriority={currentSlide === 0 ? 'high' : 'auto'}
                  loading="eager"
                  onError={(e) => handleHeroImgError(e, `${slide.id}-${slide.image}`)}
                  className="w-full h-full object-contain object-center transition-transform duration-500 group-hover/slider:scale-[1.01]"
                />
              )}
            </button>
          ) : isFullBannerSlide ? (
            <div
              onClick={onShopNow}
              className="relative z-10 w-full h-full min-h-[320px] bg-gradient-to-br from-emerald-950 via-slate-900 to-rose-950 p-8 sm:p-12 flex flex-col justify-center items-start text-white cursor-pointer"
            >
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-600 text-white mb-3">
                {slide.badge || 'BanglaXpress Official'}
              </span>
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight max-w-xl leading-tight">
                {slide.title}
              </h2>
              <p className="mt-2.5 text-sm text-slate-200 max-w-lg">{slide.subtitle}</p>
              <span className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-lg">
                <ShoppingCart className="w-4 h-4" />
                <span>{(slide as { buttonText?: string }).buttonText || t.heroOrderNow}</span>
              </span>
            </div>
          ) : (
            <>
              {/* Background Gradient */}
              <div className={`absolute inset-0 bg-gradient-to-r ${slide.bgGradient} transition-all duration-700`} />

              {/* Decorative Pattern & Glow */}
              <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
              <div className="absolute -right-16 -top-16 w-80 h-80 bg-rose-500/20 rounded-full blur-3xl" />

              {/* Content & Product Visual */}
              <div className="relative z-10 w-full p-6 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
                
                {/* Left Text */}
                <div className="flex-1 text-white text-center md:text-left">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 backdrop-blur-md text-rose-300 border border-white/20 mb-3">
                    {slide.badge}
                  </span>

                  <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
                    {slide.title}
                  </h1>

                  <p className="mt-2 text-xs sm:text-sm text-slate-300 max-w-md line-clamp-2">
                    {slide.subtitle}
                  </p>

                  {/* Pricing Box */}
                  <div className="mt-4 flex items-baseline gap-3 justify-center md:justify-start">
                    <span className="text-2xl sm:text-3xl font-extrabold text-rose-400">
                      {slide.priceText}
                    </span>
                    <span className="text-sm sm:text-base text-slate-400 line-through">
                      {slide.regularPrice}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-500 text-white">
                      {slide.discount}
                    </span>
                  </div>

                  {/* CTA Buttons */}
                  <div className="mt-6 flex flex-wrap items-center gap-3 justify-center md:justify-start">
                    <button
                      id="hero-buy-now-btn"
                      onClick={onShopNow}
                      className="px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm shadow-lg shadow-rose-600/40 hover:shadow-rose-600/60 transform hover:-translate-y-0.5 transition-all flex items-center gap-2 cursor-pointer"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>{slide.buttonText || t.heroOrderNow}</span>
                    </button>
                    <button
                      onClick={() => onSelectCategory(slide.category)}
                      className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs sm:text-sm border border-white/20 backdrop-blur-sm transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>{t.heroViewCollection}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="mt-4 text-[11px] text-slate-400 flex items-center justify-center md:justify-start gap-3">
                    <span className="flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5 text-emerald-400" />
                      {t.hero7DaysReplacement}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-amber-400" />
                      {t.heroCod}
                    </span>
                  </p>
                </div>

                {/* Right Product Image */}
                <div className="w-44 h-44 sm:w-64 sm:h-64 relative flex-shrink-0">
                  <div className="w-full h-full rounded-2xl overflow-hidden shadow-2xl border-4 border-white/10 bg-slate-800/40">
                    <img
                      src={slide.image}
                      alt={slide.title}
                      className="w-full h-full object-cover transform hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                </div>

              </div>
            </>
          )}

          {/* Slider Arrows */}
          <button
            onClick={() => setCurrentSlide((prev) => (prev - 1 + slides.length) % slides.length)}
            className={`absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm border border-white/15 transition-all z-20 cursor-pointer ${
              isFullBannerSlide ? 'opacity-60 group-hover/slider:opacity-100' : ''
            }`}
            aria-label="Previous Slide"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={() => setCurrentSlide((prev) => (prev + 1) % slides.length)}
            className={`absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm border border-white/15 transition-all z-20 cursor-pointer ${
              isFullBannerSlide ? 'opacity-60 group-hover/slider:opacity-100' : ''
            }`}
            aria-label="Next Slide"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {/* Dots Indicator */}
          <div className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20 ${isFullBannerSlide ? 'bottom-1.5' : 'bottom-3'}`}>
            {slides.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentSlide(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  currentSlide === idx
                    ? 'w-6 bg-rose-600'
                    : isFullBannerSlide && !isGreenFooterBanner
                    ? 'w-2 bg-slate-900/25 hover:bg-slate-900/50'
                    : 'w-2 bg-white/50 hover:bg-white/80'
                }`}
                aria-label={`Slide ${idx + 1}`}
              />
            ))}
          </div>

        </div>

        {/* Right Promotional Feature Cards (4 cols) */}
        <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-4">
          
          {/* Card 1: Gadgets & Electronics Category Promo */}
          <div
            className="flex-1 bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 rounded-2xl p-5 text-white flex items-center justify-between gap-3 shadow-md border border-emerald-700/50 relative overflow-hidden group cursor-pointer"
            onClick={() => onSelectCategory(gadgetsTargetCategory)}
          >
            <div className="relative z-10 min-w-0">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white uppercase tracking-wide inline-block">
                {lang === 'en' ? 'SMART PICKS' : 'স্মার্ট পিকস'}
              </span>
              <h3 className="text-base sm:text-lg font-black mt-1.5 leading-tight">
                {lang === 'en' ? 'Gadgets & Electronics' : 'গ্যাজেটস ও ইলেকট্রনিক্স'}
              </h3>
              <p className="text-xs text-emerald-100/90 mt-1 line-clamp-2">
                {lang === 'en'
                  ? 'Smartwatches, Earbuds, Fast Chargers & More'
                  : 'স্মার্টওয়াচ, ইয়ারবাডস, চার্জার ও সেরা গ্যাজেট'}
              </p>
              <span className="mt-2.5 text-xs font-bold text-amber-300 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                <span>{lang === 'en' ? 'Explore Category' : 'ক্যাটাগরি দেখুন'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden shadow-xl flex-shrink-0 border-2 border-white/70 bg-white flex items-center justify-center p-0.5">
              {gadgetsImgError ? (
                <Zap className="w-10 h-10 text-emerald-700" />
              ) : (
                <img
                  src={GADGETS_CATEGORY_LOGO_URL}
                  alt="BanglaXpress Gadgets & Electronics"
                  width={112}
                  height={112}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  loading="eager"
                  onError={(e) => {
                    const img = e.currentTarget;
                    const pngFallback = getWebpPngFallbackUrl(img.getAttribute('src') || img.src || '');
                    if (pngFallback && !img.dataset.bxPngTried) {
                      img.dataset.bxPngTried = '1';
                      img.src = pngFallback;
                      return;
                    }
                    setGadgetsImgError(true);
                  }}
                  className="w-full h-full object-contain scale-[1.03] group-hover:scale-110 transition-transform duration-300"
                />
              )}
            </div>
          </div>

          {/* Card 2: Express Delivery Guarantee */}
          <div className="flex-1 bg-slate-900 rounded-2xl p-5 text-white flex items-center justify-between shadow-md border border-slate-800 relative overflow-hidden group cursor-pointer"
            onClick={onShopNow}
          >
            <div className="relative z-10">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                {lang === 'en' ? '⚡ Super Express' : '⚡ সুপার এক্সপ্রেস'}
              </span>
              <h3 className="text-base sm:text-lg font-black mt-1">
                {t.hero24hTitle}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">{t.hero24hSubtitle}</p>
              <span className="mt-2 text-xs font-bold text-rose-400 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                <span>{t.heroViewAll}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="w-24 h-24 rounded-xl overflow-hidden shadow-md flex-shrink-0 border-2 border-white/10 bg-slate-800 flex items-center justify-center">
              <Truck className="w-12 h-12 text-rose-500 group-hover:scale-110 transition-transform" />
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};
