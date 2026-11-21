import { Category, Product } from '../types';
import { getCategorySlug, slugify } from './productUrl';

/**
 * Matches a product against any store category, collection title, subcategory, tag, or slug.
 */
export const matchesCategory = (product: Product, categoryQuery: string): boolean => {
  if (!categoryQuery || categoryQuery.toLowerCase().trim() === 'all') {
    return true;
  }

  const sel = categoryQuery.toLowerCase().trim();
  const selSlug = getCategorySlug(categoryQuery);

  const cat = (product.category || '').toLowerCase();
  const sub = (product.subcategory || '').toLowerCase();
  const colls = (product.collections || []).map((c) => c.toLowerCase());
  const tags = (product.tags || []).map((t) => t.toLowerCase());

  if (
    cat === sel ||
    sub === sel ||
    colls.includes(sel) ||
    tags.includes(sel) ||
    getCategorySlug(product.category || '') === selSlug ||
    getCategorySlug(product.subcategory || '') === selSlug ||
    (product.collections || []).some((c) => getCategorySlug(c) === selSlug)
  ) {
    return true;
  }

  if ((cat && cat.includes(sel)) || (cat && sel.includes(cat))) {
    return true;
  }

  if (
    (sel.includes('gadget') || selSlug.includes('gadget')) &&
    (cat.includes('gadget') || cat.includes('watch') || cat.includes('audio') || cat.includes('power') || cat.includes('mobile'))
  ) {
    return true;
  }

  if (
    (sel.includes('computer') || selSlug.includes('computer')) &&
    (cat.includes('computer') || cat.includes('gaming') || cat.includes('stand') || cat.includes('it') || cat.includes('riser'))
  ) {
    return true;
  }

  if (
    (sel.includes('electronic') || selSlug.includes('electronic')) &&
    (cat.includes('audio') || cat.includes('watch') || cat.includes('gadget') || cat.includes('power') || cat.includes('mobile') || cat.includes('computer'))
  ) {
    return true;
  }

  if (
    (sel.includes('best seller') || selSlug === 'best-sellers') &&
    (product.soldCount > 50 || product.rating >= 4.8 || product.isFeatured)
  ) {
    return true;
  }

  if (
    (sel.includes('health') || selSlug.includes('health')) &&
    (cat.includes('health') || cat.includes('grooming') || cat.includes('fitness'))
  ) {
    return true;
  }

  if (
    (sel.includes('home') || selSlug.includes('home')) &&
    (cat.includes('home') || cat.includes('kitchen') || cat.includes('appliance'))
  ) {
    return true;
  }

  if (
    (sel.includes('cap') || selSlug.includes('cap')) &&
    (cat.includes('cap') || cat.includes('fashion') || (product.name && product.name.toLowerCase().includes('cap')))
  ) {
    return true;
  }

  return false;
};

/**
 * Resolves a URL slug (e.g. "smart-watches" or "gadgets-and-electric-accessories")
 * back to its canonical Category metadata and display name.
 */
export const resolveCategoryBySlug = (
  slug: string,
  categories: Category[],
  products: Product[]
): { name: string; categoryObj: Category | null } | null => {
  if (!slug) return null;
  const cleanSlug = slugify(slug);
  if (!cleanSlug) return null;

  if (cleanSlug === 'all' || cleanSlug === 'all-products' || cleanSlug === 'collections') {
    return { name: 'all', categoryObj: null };
  }

  // 1. Match against registered store categories & collections
  const matchedCat = categories.find(
    (c) =>
      getCategorySlug(c.name) === cleanSlug ||
      slugify(c.slug) === cleanSlug ||
      (c.banglaName && getCategorySlug(c.banglaName) === cleanSlug)
  );
  if (matchedCat) {
    return { name: matchedCat.name, categoryObj: matchedCat };
  }

  // 2. Match against any product's primary category or collection
  for (const p of products) {
    if (p.category && getCategorySlug(p.category) === cleanSlug) {
      return { name: p.category, categoryObj: null };
    }
    if (p.subcategory && getCategorySlug(p.subcategory) === cleanSlug) {
      return { name: p.subcategory, categoryObj: null };
    }
    if (p.collections) {
      const colMatch = p.collections.find((col) => getCategorySlug(col) === cleanSlug);
      if (colMatch) {
        return { name: colMatch, categoryObj: null };
      }
    }
  }

  // 3. Dedicated fallback for Gadgets & Electronics landing slug
  if (cleanSlug === 'gadgets-and-electronics' || cleanSlug === 'gadgets-electronics') {
    const existingGadgetCat = categories.find((c) => c.name.toLowerCase().includes('gadget'));
    return {
      name: existingGadgetCat?.name || 'Gadgets & Electronics',
      categoryObj: existingGadgetCat || {
        id: 'col-gadgets-electronics',
        name: 'Gadgets & Electronics',
        banglaName: 'গ্যাজেটস ও ইলেকট্রনিক্স',
        slug: 'gadgets-and-electronics',
        iconName: 'Zap',
        image: '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.png',
        itemCount: products.filter((p) => matchesCategory(p, 'Gadgets & Electronics')).length
      }
    };
  }

  return null;
};
