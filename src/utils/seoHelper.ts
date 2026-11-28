import { Product, SEOConfig } from '../types';
import {
  generateProductUrl,
  getCategoryPath,
  getProductSlug,
  getStoreBaseUrl
} from './productUrl';
import { stripHtmlToText } from './richText';

function upsertMetaTag(
  attributeName: 'name' | 'property',
  attributeValue: string,
  content: string
) {
  let element = document.querySelector(`meta[${attributeName}="${attributeValue}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export function upsertRobotsMeta(directives: string): void {
  if (typeof document === 'undefined' || !directives) return;
  upsertMetaTag('name', 'robots', directives);
}

function upsertCanonicalLink(href: string) {
  if (!href) return;
  let linkCanonical = document.querySelector('link[rel="canonical"]');
  if (!linkCanonical) {
    linkCanonical = document.createElement('link');
    linkCanonical.setAttribute('rel', 'canonical');
    document.head.appendChild(linkCanonical);
  }
  linkCanonical.setAttribute('href', href);
}

function removeCanonicalLink() {
  const linkCanonical = document.querySelector('link[rel="canonical"]');
  if (linkCanonical) linkCanonical.remove();
}

function upsertJsonLd(data: Record<string, unknown> | Record<string, unknown>[]) {
  const scriptId = 'bx-schema-org-jsonld';
  let scriptTag = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!scriptTag) {
    scriptTag = document.createElement('script');
    scriptTag.id = scriptId;
    scriptTag.type = 'application/ld+json';
    document.head.appendChild(scriptTag);
  }
  scriptTag.textContent = JSON.stringify(data, null, 2);
}

export function buildCanonicalUrlForPath(pathname = '/'): string {
  const base = getStoreBaseUrl().replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (cleanPath === '/') return `${base}/`;
  return `${base}${cleanPath.replace(/\/+$/, '')}`;
}

export function applySEOMetaTags(seo: SEOConfig | undefined, fallbackStoreName = 'BanglaXpress') {
  if (typeof document === 'undefined') return;

  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const storeBase = getStoreBaseUrl().replace(/\/+$/, '');
  const title = seo?.metaTitle?.trim() || `${fallbackStoreName} - E-Commerce Store`;
  const description =
    seo?.metaDescription?.trim() ||
    'A modern Bangladeshi e-commerce platform with Shopify-style admin dashboard, 1-click fast checkout, bKash & Nagad payments, and inventory management.';
  const ogTitle = seo?.ogTitle?.trim() || title;
  const ogDesc = seo?.ogDescription?.trim() || description;
  const ogImg =
    seo?.ogImage?.trim() ||
    'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=1200&auto=format&fit=crop&q=80';
  const ogType = seo?.ogType || 'website';
  const twitterCard = seo?.twitterCard || 'summary_large_image';
  const twitterCreator = seo?.twitterCreator || '';
  const canonicalUrl = seo?.canonicalUrl
    ? seo.canonicalUrl.replace(/^https?:\/\/www\.banglaxpress\.store/i, 'https://banglaxpress.store')
    : buildCanonicalUrlForPath(currentPath);
  const keywords = seo?.metaKeywords || '';
  const author = seo?.author || fallbackStoreName;

  document.title = title;
  upsertRobotsMeta('index, follow');

  upsertMetaTag('name', 'title', title);
  upsertMetaTag('name', 'description', description);
  if (keywords) upsertMetaTag('name', 'keywords', keywords);
  if (author) upsertMetaTag('name', 'author', author);

  upsertMetaTag('property', 'og:title', ogTitle);
  upsertMetaTag('property', 'og:description', ogDesc);
  upsertMetaTag('property', 'og:type', ogType);
  upsertMetaTag('property', 'og:image', ogImg);
  upsertMetaTag('property', 'og:site_name', fallbackStoreName);
  if (canonicalUrl) {
    upsertMetaTag('property', 'og:url', canonicalUrl);
  }

  upsertMetaTag('name', 'twitter:card', twitterCard);
  upsertMetaTag('name', 'twitter:title', ogTitle);
  upsertMetaTag('name', 'twitter:description', ogDesc);
  upsertMetaTag('name', 'twitter:image', ogImg);
  if (twitterCreator) {
    upsertMetaTag('name', 'twitter:creator', twitterCreator);
    upsertMetaTag('name', 'twitter:site', twitterCreator);
  }

  if (canonicalUrl) {
    upsertCanonicalLink(canonicalUrl);
  }

  if (seo?.enableStructuredData !== false) {
    upsertJsonLd({
      '@context': 'https://schema.org',
      '@type': seo?.structuredDataType || 'OnlineStore',
      name: fallbackStoreName,
      url: storeBase,
      description,
      image: ogImg,
      telephone: '+8801938812599',
      priceRange: '৳৳',
      address: {
        '@type': 'PostalAddress',
        addressLocality: 'Dhaka',
        addressCountry: 'BD'
      },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${storeBase}/?search={search_term_string}`,
        'query-input': 'required name=search_term_string'
      }
    });
  }
}

export function buildDefaultProductSeo(
  product: Product,
  storeName = 'BanglaXpress'
): {
  title: string;
  description: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  url: string;
} {
  const cleanName = product.name.trim();
  const baseTitle = `${cleanName} | ${storeName}`;
  const title =
    baseTitle.length <= 65
      ? baseTitle
      : `${cleanName.slice(0, Math.max(25, 62 - storeName.length)).trim()} | ${storeName}`;

  const rawText = stripHtmlToText(
    product.shortDescription || product.description || product.banglaDescription || ''
  );
  const priceTag = `৳${product.price.toLocaleString('en-US')}`;
  const fallbackSummary = `Buy ${cleanName} at ${priceTag} from ${storeName}. Authentic ${
    product.category
  } with ${product.warranty || 'official warranty'} & fast Cash on Delivery across Bangladesh.`;

  let description = rawText || fallbackSummary;
  if (description.length < 95 && rawText) {
    description = `${rawText} Price: ${priceTag}. Order now with Cash on Delivery across Bangladesh.`;
  }
  if (description.length > 160) {
    description = `${description.slice(0, 157).trim()}...`;
  }

  const keywordSet = new Set<string>(
    [
      ...(product.tags || []),
      product.category,
      product.brand,
      `${cleanName.toLowerCase()} price in bd`,
      `buy ${cleanName.toLowerCase()} bangladesh`
    ]
      .map((k) => k?.trim())
      .filter(Boolean)
  );

  const ogImage =
    product.images?.[0] ||
    'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=1200&auto=format&fit=crop&q=80';

  const rawUrl = generateProductUrl(
    product.category,
    product.seo?.handle || product.slug || product.name
  );
  const url = rawUrl.replace(/^https?:\/\/www\.banglaxpress\.store/i, 'https://banglaxpress.store');

  return {
    title,
    description,
    keywords: Array.from(keywordSet).slice(0, 10).join(', '),
    ogTitle: title,
    ogDescription: description,
    ogImage,
    url
  };
}

export function applyProductSEOMetaTags(
  product: Product,
  fallbackStoreName = 'BanglaXpress'
) {
  if (typeof document === 'undefined' || !product) return;

  const storeBase = getStoreBaseUrl().replace(/\/+$/, '');
  const defaults = buildDefaultProductSeo(product, fallbackStoreName);
  const seoTitle = product.seo?.title?.trim() || defaults.title;
  const seoDescription = product.seo?.description?.trim() || defaults.description;
  const seoKeywords = product.seo?.keywords?.trim() || defaults.keywords;
  const ogTitle = product.seo?.ogTitle?.trim() || seoTitle;
  const ogDescription = product.seo?.ogDescription?.trim() || seoDescription;
  const ogImage = product.seo?.ogImage?.trim() || defaults.ogImage;

  const dynamicCanonical = generateProductUrl(
    product.category,
    product.seo?.handle || product.slug || product.name
  ).replace(/^https?:\/\/www\.banglaxpress\.store/i, 'https://banglaxpress.store');
  const categoryCanonical = buildCanonicalUrlForPath(getCategoryPath(product.category));
  const isDraftOrArchived = product.status === 'draft' || product.status === 'archived';

  document.title = seoTitle;
  upsertRobotsMeta(isDraftOrArchived ? 'noindex, nofollow' : 'index, follow');

  upsertMetaTag('name', 'title', seoTitle);
  upsertMetaTag('name', 'description', seoDescription);
  if (seoKeywords) {
    upsertMetaTag('name', 'keywords', seoKeywords);
  }
  upsertMetaTag('name', 'author', product.brand || fallbackStoreName);

  upsertMetaTag('property', 'og:type', 'product');
  upsertMetaTag('property', 'og:title', ogTitle);
  upsertMetaTag('property', 'og:description', ogDescription);
  upsertMetaTag('property', 'og:image', ogImage);
  upsertMetaTag('property', 'og:url', dynamicCanonical);
  upsertMetaTag('property', 'og:site_name', fallbackStoreName);
  upsertMetaTag('property', 'product:price:amount', String(product.price));
  upsertMetaTag('property', 'product:price:currency', 'BDT');

  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', ogTitle);
  upsertMetaTag('name', 'twitter:description', ogDescription);
  upsertMetaTag('name', 'twitter:image', ogImage);

  upsertCanonicalLink(dynamicCanonical);

  const productSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: seoDescription,
    image: product.images?.length ? product.images : [ogImage],
    sku: product.sku || getProductSlug(product.seo?.handle || product.slug || product.name),
    category: product.category,
    brand: {
      '@type': 'Brand',
      name: product.brand || fallbackStoreName
    },
    offers: {
      '@type': 'Offer',
      url: dynamicCanonical,
      priceCurrency: 'BDT',
      price: String(product.price),
      availability:
        product.inStock !== false && product.stockCount > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition'
    }
  };

  if (product.reviewCount > 0 && product.rating > 0) {
    productSchema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: String(product.rating),
      reviewCount: String(product.reviewCount)
    };
  }

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: `${storeBase}/`
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: product.category,
        item: categoryCanonical
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: product.name,
        item: dynamicCanonical
      }
    ]
  };

  upsertJsonLd([productSchema, breadcrumbSchema]);
}

export function applyCollectionOrPageSEOMetaTags(params: {
  title: string;
  description: string;
  path: string;
  schemaType?: 'CollectionPage' | 'WebPage' | 'Article';
  breadcrumbName?: string;
  robots?: string;
  ogImage?: string;
  fallbackStoreName?: string;
}): void {
  if (typeof document === 'undefined') return;
  const storeName = params.fallbackStoreName || 'BanglaXpress';
  const storeBase = getStoreBaseUrl().replace(/\/+$/, '');
  const canonicalUrl = buildCanonicalUrlForPath(params.path);
  const fullTitle = params.title.includes(storeName) ? params.title : `${params.title} | ${storeName}`;
  const robotsValue = params.robots || 'index, follow';

  document.title = fullTitle;
  upsertRobotsMeta(robotsValue);
  upsertMetaTag('name', 'title', fullTitle);
  upsertMetaTag('name', 'description', params.description);
  upsertMetaTag('property', 'og:type', params.schemaType === 'Article' ? 'article' : 'website');
  upsertMetaTag('property', 'og:title', fullTitle);
  upsertMetaTag('property', 'og:description', params.description);
  upsertMetaTag('property', 'og:url', canonicalUrl);
  upsertMetaTag('property', 'og:site_name', storeName);
  if (params.ogImage) {
    upsertMetaTag('property', 'og:image', params.ogImage);
    upsertMetaTag('name', 'twitter:image', params.ogImage);
  }
  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', fullTitle);
  upsertMetaTag('name', 'twitter:description', params.description);

  if (robotsValue.includes('noindex')) {
    removeCanonicalLink();
  } else {
    upsertCanonicalLink(canonicalUrl);
  }

  const pageSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': params.schemaType || 'WebPage',
    name: params.title,
    description: params.description,
    url: canonicalUrl
  };

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: `${storeBase}/`
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: params.breadcrumbName || params.title,
        item: canonicalUrl
      }
    ]
  };

  upsertJsonLd([pageSchema, breadcrumbSchema]);
}

