import React from 'react';
import { Product } from '../types';
import { ProductReviewsSection } from './ProductReviewsSection';
import { getProductTitle } from '../utils/translations';

interface ProductReviewCarouselProps {
  product: Product;
  lang?: 'en' | 'bn';
}

export const ProductReviewCarousel: React.FC<ProductReviewCarouselProps> = ({
  product,
  lang = 'bn'
}) => {
  return (
    <div className="mt-6">
      <ProductReviewsSection
        compact
        productId={product.id}
        productName={getProductTitle(product, lang)}
        lang={lang}
      />
    </div>
  );
};
