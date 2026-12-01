import type { Category, Product } from '../types.ts';
import { getCategorySlug, slugify } from './productUrl.ts';

export interface CollectionRuleInput {
  id?: string;
  collectionId?: string;
  title?: string;
  name?: string;
  slug?: string;
  description?: string;
  image?: string;
  published?: boolean;
  status?: 'active' | 'archived';
  channels?: {
    onlineStore?: boolean;
    pos?: boolean;
    facebookInstagram?: boolean;
    shopApp?: boolean;
  };
  conditionField?: string;
  conditionOperator?: string;
  conditionValue?: string;
  productIds?: string[];
  excludedProductIds?: string[];
  productsCount?: number;
}

/**
 * Evaluates a single automated collection rule condition against a product.
 */
export const evaluateCollectionCondition = (
  product: Product,
  conditionField?: string,
  conditionOperator?: string,
  conditionValue?: string
): boolean => {
  const field = (conditionField || '').trim();
  const operator = (conditionOperator || 'is equal to').trim().toLowerCase();
  const rawVal = (conditionValue || '').trim();

  if (!field || !rawVal) return false;
  const valLower = rawVal.toLowerCase();

  if (field === 'Product category') {
    const catLower = (product.category || '').trim().toLowerCase();
    const subLower = (product.subcategory || '').trim().toLowerCase();
    if (operator === 'contains') {
      return catLower.includes(valLower) || subLower.includes(valLower);
    }
    return catLower === valLower || subLower === valLower;
  }

  if (field === 'Product title') {
    const nameLower = (product.name || '').trim().toLowerCase();
    const bnLower = (product.banglaName || '').trim().toLowerCase();
    if (operator === 'contains') {
      return nameLower.includes(valLower) || bnLower.includes(valLower);
    }
    return nameLower === valLower || bnLower === valLower;
  }

  if (field === 'Product tag') {
    const tags = Array.isArray(product.tags) ? product.tags : [];
    if (operator === 'contains') {
      return tags.some((t) => (t || '').trim().toLowerCase().includes(valLower));
    }
    return tags.some((t) => {
      const normalized = (t || '').trim().toLowerCase();
      return normalized === valLower || normalized.includes(valLower);
    });
  }

  if (field === 'Product price') {
    const num = Number(rawVal);
    if (Number.isNaN(num)) return false;
    if (operator === 'is greater than') return product.price > num;
    if (operator === 'is less than') return product.price < num;
    return product.price === num;
  }

  return false;
};

/**
 * Checks whether a single product belongs to a specific backend collection.
 * Supports manual inclusions, explicit product.collections assignments,
 * automated condition rules, and explicit exclusions without double counting.
 */
export const doesProductBelongToCollection = (
  product: Product,
  col: CollectionRuleInput
): boolean => {
  if (!product || !col) return false;

  const excludedSet = new Set(Array.isArray(col.excludedProductIds) ? col.excludedProductIds : []);
  if (excludedSet.has(product.id)) {
    return false;
  }

  const colTitle = (col.title || col.name || '').trim();
  const colTitleLower = colTitle.toLowerCase();
  const colSlug = getCategorySlug(col.slug || colTitle);
  const candidateColIds = new Set<string>(
    [col.collectionId, col.id]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .flatMap((v) => (v.startsWith('cat-col-') ? [v, v.slice(4)] : [v]))
  );

  // 1. Canonical Collection ID assignment on product record
  if (
    candidateColIds.size > 0 &&
    ((product.collectionId && candidateColIds.has(product.collectionId)) ||
      (Array.isArray(product.collectionIds) &&
        product.collectionIds.some((cid) => candidateColIds.has(cid))))
  ) {
    return true;
  }

  // 2. Explicit manual product selection on collection record
  if (Array.isArray(col.productIds) && col.productIds.includes(product.id)) {
    return true;
  }

  // 3. Explicit collection name assignment on product record
  const productCols = Array.isArray(product.collections) ? product.collections : [];
  if (
    colTitle &&
    productCols.some((c) => {
      const cLower = (c || '').trim().toLowerCase();
      return cLower === colTitleLower || (colSlug && getCategorySlug(c) === colSlug);
    })
  ) {
    return true;
  }

  // 3. Direct product primary category/subcategory exact match with collection title
  const prodCatLower = (product.category || '').trim().toLowerCase();
  const prodSubLower = (product.subcategory || '').trim().toLowerCase();
  if (
    colTitle &&
    (prodCatLower === colTitleLower ||
      prodSubLower === colTitleLower ||
      (colSlug &&
        (getCategorySlug(product.category || '') === colSlug ||
          getCategorySlug(product.subcategory || '') === colSlug)))
  ) {
    return true;
  }

  // 4. Automated condition rule (Product category / title / tag / price)
  if (col.conditionField && col.conditionValue && col.conditionValue.trim()) {
    if (
      evaluateCollectionCondition(
        product,
        col.conditionField,
        col.conditionOperator,
        col.conditionValue
      )
    ) {
      return true;
    }
  }

  return false;
};

/**
 * Returns deduplicated list of products belonging to a collection.
 */
export const getCollectionProducts = (
  products: Product[],
  col: CollectionRuleInput
): Product[] => {
  if (!Array.isArray(products) || !col) return [];
  const seenIds = new Set<string>();
  const matched: Product[] = [];

  for (const product of products) {
    if (!product?.id || seenIds.has(product.id)) continue;
    if (doesProductBelongToCollection(product, col)) {
      seenIds.add(product.id);
      matched.push(product);
    }
  }

  return matched;
};

/**
 * Matches a product against a backend collection (if categoryObj is supplied)
 * or fallback product category/tag/slug string (for direct category views).
 */
export const matchesCategory = (
  product: Product,
  categoryQuery: string,
  categoryObj?: CollectionRuleInput | null
): boolean => {
  if (!categoryQuery || categoryQuery.toLowerCase().trim() === 'all') {
    return true;
  }

  if (categoryObj) {
    return doesProductBelongToCollection(product, categoryObj);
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
    (sel.includes('health') || selSlug.includes('health')) &&
    (cat.includes('health') || cat.includes('grooming') || cat.includes('fitness'))
  ) {
    return true;
  }

  if (
    (sel.includes('home') || sel.includes('kitchen') || selSlug.includes('kitchen') || selSlug.includes('home')) &&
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
 * Resolves a URL slug (e.g. "electronics" or "gadgets-electric-accessories")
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

  // 1. Match against registered backend store collections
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

  // 3. Redirect legacy /gadgets-and-electronics link to active Gadget backend collection if present
  if (cleanSlug === 'gadgets-and-electronics' || cleanSlug === 'gadgets-electronics') {
    const existingGadgetCat = categories.find((c) => c.name.toLowerCase().includes('gadget'));
    if (existingGadgetCat) {
      return {
        name: existingGadgetCat.name,
        categoryObj: existingGadgetCat
      };
    }
  }

  return null;
};
