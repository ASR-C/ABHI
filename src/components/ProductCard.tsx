import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star, Plus } from 'lucide-react';
import type { Product } from '@/types';
import { formatINR } from '@/lib/utils';
import { useCart } from '@/lib/cart';
import { useWishlist } from '@/lib/wishlist';

type Props = { product: Product };

export function ProductCard({ product }: Props) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const image = product.product_images?.[0]?.url;
  const hasDiscount = product.mrp != null && product.mrp > product.base_price;
  const discountPct = hasDiscount ? Math.round(((product.mrp! - product.base_price) / product.mrp!) * 100) : 0;
  const hasVariants = (product.product_variants?.length ?? 0) > 0;
  const variantTotalStock = hasVariants
    ? (product.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0)
    : product.stock;
  const outOfStock = variantTotalStock === 0;

  const inWishlist = isInWishlist(product.id);

  async function quickAdd() {
    setAdding(true);
    setError(null);
    try {
      await addToCart(product, null, 1, null, product.base_price);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
        return;
      }
      setError(msg || 'Could not add to cart.');
    } finally {
      setAdding(false);
    }
  }

  async function toggleWishlistClick() {
    setError(null);
    try {
      await toggleWishlist(product.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product.slug}`));
        return;
      }
      setError(msg || 'Please sign in to use your wishlist.');
    }
  }

  return (
    <div className="group">
      <div className="relative mb-4 overflow-hidden bg-beige">
        <Link
          to={`/product/${product.slug}`}
          className="block aspect-[4/5] w-full"
          aria-label={`View ${product.name}`}
        >
          {image ? (
            <img
              src={image}
              alt={product.product_images?.[0]?.alt_text ?? product.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-serif text-4xl text-charcoal/20">AE</div>
          )}
        </Link>

        {hasDiscount && (
          <span className="pointer-events-none absolute top-3 left-3 bg-charcoal text-ivory text-[10px] uppercase tracking-widest2 px-2.5 py-1.5">
            {discountPct}% Off
          </span>
        )}

        <button
          type="button"
          onClick={toggleWishlistClick}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 backdrop-blur transition-colors ${
            inWishlist ? 'text-bronze' : 'text-charcoal hover:text-bronze'
          }`}
        >
          <Heart size={16} fill={inWishlist ? 'currentColor' : 'none'} strokeWidth={1.5} />
        </button>

        <div className="absolute inset-x-3 bottom-3 flex gap-2 opacity-100 sm:opacity-0 sm:translate-y-2 transition-all duration-300 sm:group-hover:opacity-100 sm:group-hover:translate-y-0">
          {product.customizable && (
            <Link
              to={`/customize/${product.slug}`}
              className="flex-1 bg-white/95 backdrop-blur text-charcoal text-[10px] uppercase tracking-widest2 text-center py-2.5 hover:text-bronze transition-colors"
            >
              Customizable
            </Link>
          )}
          {hasVariants ? (
            <Link
              to={`/product/${product.slug}`}
              className="flex-1 bg-charcoal text-ivory text-[10px] uppercase tracking-widest2 py-2.5 text-center hover:bg-bronze transition-colors"
            >
              {outOfStock ? 'Sold Out' : 'Select Option'}
            </Link>
          ) : (
            <button
              type="button"
              onClick={quickAdd}
              disabled={adding || outOfStock}
              className="flex-1 bg-charcoal text-ivory text-[10px] uppercase tracking-widest2 py-2.5 flex items-center justify-center gap-1.5 hover:bg-bronze transition-colors disabled:opacity-60"
            >
              <Plus size={13} />
              {outOfStock ? 'Sold Out' : adding ? 'Adding...' : 'Quick Add'}
            </button>
          )}
        </div>
      </div>

      {product.review_count > 0 && product.rating != null && (
        <div className="mb-1.5 flex items-center gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              size={11}
              className={i < Math.round(product.rating!) ? 'text-bronze' : 'text-charcoal/20'}
              fill={i < Math.round(product.rating!) ? 'currentColor' : 'none'}
            />
          ))}
          <span className="text-[11px] text-charcoal/50 ml-1">({product.review_count})</span>
        </div>
      )}

      <Link to={`/product/${product.slug}`} className="block hover:text-bronze transition-colors">
        <h3 className="font-serif text-base font-medium leading-snug">{product.name}</h3>
      </Link>
      {product.tagline && <p className="mt-0.5 text-xs text-charcoal/50">{product.tagline}</p>}
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-sm font-medium">{formatINR(product.base_price)}</span>
        {hasDiscount && <span className="text-xs text-charcoal/40 line-through">{formatINR(product.mrp!)}</span>}
      </div>
      {error && <p className="mt-1 text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
