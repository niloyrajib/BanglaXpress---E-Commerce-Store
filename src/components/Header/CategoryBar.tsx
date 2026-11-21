import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutGrid,
  Flame,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  Watch,
  Headphones,
  Zap,
  Laptop,
  Home,
  Shirt,
  Sparkles,
  Smartphone,
  Tag
} from 'lucide-react';
import { Category } from '../../types';
import type { CmsNavigationLink } from '../../types/cms';
import { TRANSLATIONS, getCategoryDisplayName } from '../../utils/translations';

interface CategoryBarProps {
  categories: Category[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  onScrollToFlashSale: () => void;
  onOpenTracking: () => void;
  cmsLinks?: CmsNavigationLink[];
  onNavigateCmsPath?: (path: string) => void;
  lang?: 'en' | 'bn';
}

interface CarouselCategoryItem {
  id: string;
  value: string;
  labelEn: string;
  labelBn: string;
  iconName?: string;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Watch,
  Headphones,
  Zap,
  Laptop,
  Home,
  Shirt,
  Sparkles,
  Smartphone,
  Tag
};

function resolveCategoryIcon(name: string, iconName?: string): React.ComponentType<{ className?: string }> {
  if (iconName && ICON_MAP[iconName]) {
    return ICON_MAP[iconName];
  }
  const lower = name.toLowerCase();
  if (lower.includes('watch')) return Watch;
  if (lower.includes('earbud') || lower.includes('audio') || lower.includes('headphone')) return Headphones;
  if (lower.includes('power') || lower.includes('charg')) return Zap;
  if (lower.includes('computer') || lower.includes('gaming') || lower.includes('laptop')) return Laptop;
  if (lower.includes('home') || lower.includes('kitchen') || lower.includes('appliance')) return Home;
  if (lower.includes('cap') || lower.includes('fashion') || lower.includes('shirt')) return Shirt;
  if (lower.includes('mobile') || lower.includes('phone')) return Smartphone;
  if (lower.includes('health') || lower.includes('groom') || lower.includes('gadget')) return Sparkles;
  return Tag;
}

const FEATURED_QUICK_CATEGORIES: CarouselCategoryItem[] = [
  {
    id: 'quick-smart-watches',
    value: 'Smart Watches',
    labelEn: 'Smart Watches',
    labelBn: 'স্মার্টওয়াচ',
    iconName: 'Watch'
  },
  {
    id: 'quick-earbuds-audio',
    value: 'Earbuds & Audio',
    labelEn: 'Earbuds & Audio',
    labelBn: 'ইয়ারবাডস ও অডিও',
    iconName: 'Headphones'
  },
  {
    id: 'quick-caps-collection',
    value: "Men's Caps & Fashion",
    labelEn: 'Caps Collection',
    labelBn: 'ক্যাপ কালেকশন',
    iconName: 'Shirt'
  },
  {
    id: 'quick-home-kitchen',
    value: 'Home & Kitchen',
    labelEn: 'Home Appliances',
    labelBn: 'হোম এপ্লায়েন্স',
    iconName: 'Home'
  }
];

export const CategoryBar: React.FC<CategoryBarProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
  onScrollToFlashSale,
  onOpenTracking,
  cmsLinks = [],
  onNavigateCmsPath,
  lang = 'bn'
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Track pointer drag for smooth mouse dragging without hijacking clicks
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const scrollStartLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);

  const t = TRANSLATIONS[lang];

  // Combine featured quick categories + store categories without duplicates
  const carouselCategories = useMemo<CarouselCategoryItem[]>(() => {
    const items: CarouselCategoryItem[] = [...FEATURED_QUICK_CATEGORIES];
    const seen = new Set(items.map((item) => item.value.toLowerCase()));

    categories.forEach((cat) => {
      const normalized = cat.name.toLowerCase().trim();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        items.push({
          id: cat.id,
          value: cat.name,
          labelEn: cat.name,
          labelBn: cat.banglaName || cat.name,
          iconName: cat.iconName
        });
      }
    });

    return items;
  }, [categories]);

  const updateScrollButtons = useCallback(() => {
    const el = carouselRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    const el = carouselRef.current;
    if (!el) return;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateScrollButtons();
      });
      observer.observe(el);
    }

    window.addEventListener('resize', updateScrollButtons);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [updateScrollButtons, carouselCategories, lang]);

  // Smoothly center active category horizontally inside carousel without scrolling window vertically
  useEffect(() => {
    const container = carouselRef.current;
    const activeBtn = itemRefs.current[selectedCategory];
    if (!container || !activeBtn) return;

    const targetLeft =
      activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.offsetWidth / 2;

    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth'
    });
  }, [selectedCategory]);

  // Close desktop dropdown when clicking outside
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [dropdownOpen]);

  const scrollCarouselBy = (direction: 'left' | 'right') => {
    const el = carouselRef.current;
    if (!el) return;
    const step = Math.max(180, Math.round(el.clientWidth * 0.65));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = carouselRef.current;
    if (!el) return;
    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX;
    scrollStartLeftRef.current = el.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const el = carouselRef.current;
    if (!el) return;
    const delta = e.pageX - dragStartXRef.current;
    if (Math.abs(delta) > 6) {
      hasDraggedRef.current = true;
    }
    el.scrollLeft = scrollStartLeftRef.current - delta;
  };

  const handleMouseUpOrLeave = () => {
    isDraggingRef.current = false;
    // Reset drag guard right after click event tick
    setTimeout(() => {
      hasDraggedRef.current = false;
    }, 0);
  };

  const runIfNotDragged = (action: () => void) => {
    if (hasDraggedRef.current) return;
    action();
  };

  return (
    <nav
      aria-label={lang === 'en' ? 'Category navigation' : 'ক্যাটাগরি নেভিগেশন'}
      className="bg-white border-b border-gray-200/80 relative z-30 shadow-2xs"
    >
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 flex items-center gap-2 md:gap-4">
        {/* All Categories Dropdown Menu (Desktop md+) */}
        <div ref={dropdownRef} className="relative hidden md:block shrink-0">
          <button
            id="all-categories-dropdown-btn"
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2.5 bg-rose-600 hover:bg-rose-700 text-white px-4 lg:px-5 py-3 text-xs font-bold uppercase tracking-wider rounded-t-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>{t.allCategories}</span>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {/* Mega Dropdown Menu */}
          {dropdownOpen && (
            <div
              onMouseLeave={() => setDropdownOpen(false)}
              className="absolute top-full left-0 w-64 bg-white border border-gray-200 shadow-xl rounded-b-xl z-50 py-2 divide-y divide-gray-100 animate-in fade-in slide-in-from-top-1 duration-150"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('all');
                  setDropdownOpen(false);
                }}
                className={`w-full text-left px-4 py-2.5 text-xs font-semibold flex items-center justify-between hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer ${
                  selectedCategory === 'all' ? 'bg-rose-50 text-rose-600' : 'text-gray-700'
                }`}
              >
                <span>{lang === 'en' ? 'All Products' : 'সব প্রোডাক্ট (All Products)'}</span>
                <span className="text-[11px] text-gray-400">View all</span>
              </button>

              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.name);
                    setDropdownOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2.5 text-xs font-medium flex items-center justify-between hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer ${
                    selectedCategory === cat.name ? 'bg-rose-50 text-rose-600 font-bold' : 'text-gray-700'
                  }`}
                >
                  <div className="flex flex-col">
                    <span>{getCategoryDisplayName(cat, lang)}</span>
                    <span className="text-[10px] text-gray-400">
                      {lang === 'bn' ? cat.name : cat.banglaName || ''}
                    </span>
                  </div>
                  <span className="text-[10px] bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded font-mono">
                    {cat.itemCount}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Horizontal Scrolling Category Carousel (Mobile-first + responsive overflow on all screens) */}
        <div className="relative flex-1 min-w-0 flex items-center">
          {/* Left Fade & Scroll Arrow */}
          {canScrollLeft && (
            <div className="absolute left-0 inset-y-0 z-10 flex items-center pr-3 bg-gradient-to-r from-white via-white/95 to-transparent pointer-events-none">
              <button
                type="button"
                onClick={() => scrollCarouselBy('left')}
                aria-label={lang === 'en' ? 'Scroll categories left' : 'বাম দিকে স্ক্রল করুন'}
                className="pointer-events-auto w-7 h-7 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-700 hover:text-rose-600 hover:border-rose-300 active:scale-95 transition-all cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Scrollable Track */}
          <div
            ref={carouselRef}
            onScroll={updateScrollButtons}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onMouseLeave={handleMouseUpOrLeave}
            className="w-full flex items-center gap-1.5 sm:gap-2.5 md:gap-4 overflow-x-auto scroll-smooth snap-x snap-proximity touch-pan-x no-scrollbar py-2 md:py-0 px-1 select-none"
          >
            {/* Home / All */}
            <button
              ref={(el) => {
                itemRefs.current['all'] = el;
              }}
              type="button"
              onClick={() => runIfNotDragged(() => onSelectCategory('all'))}
              className={`snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 md:px-2 md:py-3 rounded-lg md:rounded-none text-xs font-semibold transition-all cursor-pointer border md:border-0 md:border-b-2 ${
                selectedCategory === 'all'
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs md:shadow-none md:bg-transparent md:text-rose-600 md:font-bold md:border-rose-600'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-rose-50 hover:text-rose-600 md:bg-transparent md:border-transparent'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 md:hidden shrink-0" />
              <span>{t.home}</span>
            </button>

            {/* Flash Deals Quick Scroll */}
            <button
              type="button"
              onClick={() => runIfNotDragged(onScrollToFlashSale)}
              className="snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 md:px-2 md:py-3 rounded-lg md:rounded-none text-xs font-bold text-rose-600 bg-rose-50/80 border border-rose-200 md:bg-transparent md:border-0 md:border-b-2 md:border-transparent hover:text-rose-700 hover:bg-rose-100/70 md:hover:bg-transparent transition-colors cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 fill-rose-600 text-rose-600 shrink-0 animate-pulse" />
              <span>{t.flashDealsNav}</span>
            </button>

            {/* Dynamic Scrollable Category Items */}
            {carouselCategories.map((item) => {
              const isSelected = selectedCategory === item.value;
              const IconComp = resolveCategoryIcon(item.labelEn, item.iconName);
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[item.value] = el;
                  }}
                  type="button"
                  onClick={() => runIfNotDragged(() => onSelectCategory(item.value))}
                  className={`snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 md:px-2 md:py-3 rounded-lg md:rounded-none text-xs transition-all cursor-pointer border md:border-0 md:border-b-2 ${
                    isSelected
                      ? 'bg-rose-600 text-white border-rose-600 font-bold shadow-xs md:shadow-none md:bg-transparent md:text-rose-600 md:border-rose-600'
                      : 'bg-gray-50 text-gray-700 border-gray-200 font-medium hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 md:bg-transparent md:border-transparent'
                  }`}
                >
                  <IconComp
                    className={`w-3.5 h-3.5 md:hidden shrink-0 ${
                      isSelected ? 'text-white' : 'text-gray-500'
                    }`}
                  />
                  <span>{lang === 'en' ? item.labelEn : item.labelBn}</span>
                </button>
              );
            })}

            {/* CMS Header Navigation Links */}
            {cmsLinks
              .filter(
                (lnk) =>
                  lnk.active &&
                  !lnk.parentId &&
                  (lnk.menuLocation === 'header_main' || lnk.menuLocation === 'header_promo') &&
                  lnk.url !== '/' &&
                  lnk.url !== '/#track'
              )
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((lnk) => (
                <a
                  key={lnk.id}
                  href={lnk.url}
                  target={lnk.openInNewTab ? '_blank' : undefined}
                  rel={lnk.openInNewTab ? 'noreferrer' : undefined}
                  onClick={(e) => {
                    if (
                      lnk.linkType === 'internal' &&
                      onNavigateCmsPath &&
                      !lnk.openInNewTab
                    ) {
                      e.preventDefault();
                      onNavigateCmsPath(lnk.url);
                    }
                  }}
                  className="snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 md:px-2 md:py-3 rounded-lg md:rounded-none text-xs font-semibold text-gray-700 bg-gray-50 border border-gray-200 md:bg-transparent md:border-0 md:border-b-2 md:border-transparent hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <span>{lang === 'en' ? lnk.labelEn : lnk.labelBn || lnk.labelEn}</span>
                </a>
              ))}

            {/* Order Tracking */}
            <button
              type="button"
              onClick={() => runIfNotDragged(onOpenTracking)}
              className="snap-start shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 md:px-2 md:py-3 rounded-lg md:rounded-none text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 md:bg-transparent md:border-0 md:border-b-2 md:border-transparent hover:text-sky-800 hover:bg-sky-100/70 md:hover:bg-transparent transition-colors cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{t.orderTrackingNav}</span>
            </button>
          </div>

          {/* Right Fade & Scroll Arrow */}
          {canScrollRight && (
            <div className="absolute right-0 inset-y-0 z-10 flex items-center pl-3 bg-gradient-to-l from-white via-white/95 to-transparent pointer-events-none">
              <button
                type="button"
                onClick={() => scrollCarouselBy('right')}
                aria-label={lang === 'en' ? 'Scroll categories right' : 'ডান দিকে স্ক্রল করুন'}
                className="pointer-events-auto w-7 h-7 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-700 hover:text-rose-600 hover:border-rose-300 active:scale-95 transition-all cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Right Badges (Desktop lg+) */}
        <div className="hidden lg:flex items-center gap-3 text-xs text-gray-500 font-medium shrink-0">
          <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-[11px] font-semibold">{t.codBadgeNav}</span>
          </div>
        </div>
      </div>
    </nav>
  );
};
