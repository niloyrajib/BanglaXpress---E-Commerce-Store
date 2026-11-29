import React, { useMemo } from 'react';
import {
  ArrowRight,
  Watch,
  Headphones,
  Zap,
  Laptop,
  Home,
  Shirt,
  Sparkles,
  Smartphone,
  ExternalLink
} from 'lucide-react';
import { Category } from '../types';
import { getCategoryDisplayName } from '../utils/translations';
import { getCategoryPath } from '../utils/productUrl';

interface CategoryNavGridProps {
  categories: Category[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  title?: string;
  subtitle?: string;
  lang?: 'en' | 'bn';
  isLoading?: boolean;
}

const ICON_MAP: Record<string, any> = {
  Watch,
  Headphones,
  Zap,
  Laptop,
  Home,
  Shirt,
  Sparkles,
  Smartphone
};

const FALLBACK_IMG = '/favicon.svg';

export const CategoryNavGrid: React.FC<CategoryNavGridProps> = ({
  categories,
  selectedCategory,
  onSelectCategory,
  title,
  subtitle,
  lang = 'bn',
  isLoading = false
}) => {
  const defaultTitle = lang === 'en' ? 'Browse Popular Categories' : 'পপুলার ক্যাটাগরি ব্রাউজ করুন';
  const defaultSubtitle = lang === 'en' ? 'Find your favorite gadgets with ease' : 'আপনার পছন্দের পণ্যটি খুব সহজেই খুঁজে নিন';
  const displayTitle = title || defaultTitle;
  const displaySubtitle = subtitle || defaultSubtitle;
  const handleCategoryClick = (cat: Category) => {
    if (cat.link) {
      if (cat.link.startsWith('http://') || cat.link.startsWith('https://')) {
        window.open(cat.link, '_blank', 'noopener,noreferrer');
        return;
      }
      if (cat.link.startsWith('#')) {
        const el = document.querySelector(cat.link);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
          return;
        }
      }
    }
    onSelectCategory(cat.name);
  };

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => {
      const nameA = (a.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const nameB = (b.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return nameA.localeCompare(nameB, 'en', { sensitivity: 'base', numeric: true });
    });
  }, [categories]);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight">
            {displayTitle}
          </h2>
          <p className="text-xs text-gray-500">
            {displaySubtitle}
          </p>
        </div>

        {selectedCategory !== 'all' && (
          <button
            onClick={() => onSelectCategory('all')}
            className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
          >
            <span>{lang === 'en' ? 'Show All' : 'সব দেখুন (Show All)'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {sortedCategories.length === 0 ? (
        isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 gap-3.5 sm:gap-4" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="p-3.5 sm:p-4 rounded-2xl border border-gray-200 bg-white flex flex-col items-center justify-between min-h-[160px] sm:min-h-[178px]"
              >
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gray-100 animate-pulse mb-2.5" />
                <div className="h-3.5 bg-gray-200 rounded w-3/4 animate-pulse" />
                <div className="h-3 bg-gray-100 rounded-full w-1/2 animate-pulse mt-1.5" />
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center">
            <p className="text-xs font-semibold text-gray-500">
              {lang === 'en'
                ? 'No published collections available at the moment.'
                : 'বর্তমানে কোনো পাবলিশড কালেকশন নেই।'}
            </p>
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 gap-3.5 sm:gap-4">
          {sortedCategories.map((cat) => {
            const IconComp = ICON_MAP[cat.iconName] || Zap;
            const isSelected = selectedCategory === cat.name;
            const href = cat.link || getCategoryPath(cat.name);
            const itemCount = typeof cat.itemCount === 'number' ? cat.itemCount : 0;
            const subtext =
              (cat.description && cat.description.trim()) ||
              (cat.banglaName && cat.banglaName !== cat.name ? cat.banglaName : '');

            return (
              <a
                key={cat.id}
                href={href}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  handleCategoryClick(cat);
                }}
                className={`p-3.5 sm:p-4 rounded-2xl border text-center cursor-pointer transition-all duration-200 group flex flex-col items-center justify-between min-h-[160px] sm:min-h-[178px] ${
                  isSelected
                    ? 'border-rose-600 bg-rose-50/80 shadow-md ring-2 ring-rose-200 scale-102'
                    : 'border-gray-200 hover:border-rose-300 bg-white hover:shadow-md'
                }`}
                title={
                  cat.description
                    ? `${cat.name} — ${cat.description}`
                    : cat.link
                    ? `Link: ${cat.link}`
                    : `${cat.name} (${getCategoryPath(cat.name)})`
                }
              >
                {/* Category Logo / Image: Big, crisp, and highly visible */}
                <div
                  className={`w-20 h-20 sm:w-24 sm:h-24 rounded-2xl flex items-center justify-center transition-all overflow-hidden mb-2.5 relative bg-gradient-to-b from-gray-50 to-gray-100/70 border border-gray-200/80 p-2 shadow-2xs ${
                    isSelected
                      ? 'ring-2 ring-rose-500 shadow-xs bg-white'
                      : 'group-hover:scale-105 group-hover:shadow-xs group-hover:border-rose-200 bg-white'
                  }`}
                >
                  {cat.image ? (
                    <img
                      src={cat.image}
                      alt={cat.name}
                      width={96}
                      height={96}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain filter drop-shadow-xs transition-transform duration-300 group-hover:scale-110"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallbackApplied) return;
                        img.dataset.fallbackApplied = '1';
                        img.src = FALLBACK_IMG;
                      }}
                    />
                  ) : (
                    <IconComp className="w-10 h-10 text-gray-700 group-hover:text-rose-600 transition-colors" />
                  )}
                </div>

                <div className="w-full">
                  <h3 className="text-xs sm:text-sm font-bold text-gray-900 line-clamp-1 group-hover:text-rose-600 transition-colors">
                    {getCategoryDisplayName(cat, lang)}
                  </h3>
                  {subtext ? (
                    <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-1">
                      {subtext}
                    </p>
                  ) : (
                    <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                      {cat.name}
                    </p>
                  )}
                </div>

                <div className="mt-1.5 flex items-center gap-1">
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 group-hover:bg-rose-50 group-hover:text-rose-600 transition-colors">
                    {itemCount}{' '}
                    {lang === 'en' ? (itemCount === 1 ? 'item' : 'items') : 'আইটেম'}
                  </span>
                  {cat.link && (
                    <ExternalLink className="w-2.5 h-2.5 text-rose-500 opacity-60 group-hover:opacity-100" />
                  )}
                </div>
              </a>
            );
          })}
        </div>
      )}
    </section>
  );
};
