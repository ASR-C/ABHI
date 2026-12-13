import { Link } from 'react-router-dom';
import { Heart, Star, Plus } from 'lucide-react';
import type { Product } from '@/types';
import { formatINR } from '@/lib/utils';
import { useCart } from '@/lib/cart';
import { useWishlist } from '@/lib/wishlist';
import { useState } from 'react';

type Props = { product: Product };

export function ProductCard({ product }: Props) {
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const image = product.product_images?.[0]?.url;
  const hasDiscount = product.mrp != null && product.mrp > product.base_price;
  const discountPct = hasDiscount ? Math.round(((product.mrp! - product.base_price) / product.mrp!) * 100) : 0;
  const inWishlist = isInWishlist(product.id);

  async function quickAdd(e: React.MouseEvent) {
    e.preventDefault();
    setAdding(true);
    setError(null);
    try {
      await addToCart(product, null, 1, null, product.base_price);
    } catch (err: any) {
      setError(err?.message ?? 'Could not add to cart.');
    } finally {
      setAdding(false);
    }
  }

  async function toggleWishlistClick(e: React.MouseEvent) {
    e.preventDefault();
    try {
      await toggleWishlist(product.id);
    } catch (err: any) {
      setError(err?.message ?? 'Please sign in to use your wishlist.');
    }
  }

  return (
    <Link
      to={`/product/${product.slug}`}
      className="group block"
      aria-label={`View ${product.name}`}
    >
      <div className="relative mb-4 overflow-hidden bg-beige">
        <div className="aspect-[4/5] w-full">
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
        </div>

        {hasDiscount && (
          <span className="absolute top-3 left-3 bg-charcoal text-ivory text-[10px] uppercase tracking-widest2 px-2.5 py-1.5">
            {discountPct}% Off
          </span>
        )}

        <button
          onClick={toggleWishlistClick}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 backdrop-blur transition-colors ${
            inWishlist ? 'text-bronze' : 'text-charcoal hover:text-bronze'
          }`}
        >
          <Heart size={16} fill={inWishlist ? 'currentColor' : 'none'} strokeWidth={1.5} />
        </button>

        <div className="absolute inset-x-3 bottom-3 flex gap-2 opacity-0 translate-y-2 transition-all duration-300 group-hover:opacity-100 group-hover:translate-y-0">
          {product.customizable && (
            <span className="flex-1 bg-white/95 backdrop-blur text-charcoal text-[10px] uppercase tracking-widest2 text-center py-2.5">
              Customizable
            </span>
          )}
          <button
            onClick={quickAdd}
            disabled={adding || product.stock === 0}
            className="flex-1 bg-charcoal text-ivory text-[10px] uppercase tracking-widest2 py-2.5 flex items-center justify-center gap-1.5 hover:bg-bronze transition-colors disabled:opacity-60"
          >
            <Plus size={13} />
            {product.stock === 0 ? 'Sold Out' : adding ? 'Adding...' : 'Quick Add'}
          </button>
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

      <h3 className="font-serif text-base font-medium leading-snug">{product.name}</h3>
      {product.tagline && <p className="mt-0.5 text-xs text-charcoal/50">{product.tagline}</p>}
      <div className="mt-1.5 flex items-baseline gap-2">
        <span className="text-sm font-medium">{formatINR(product.base_price)}</span>
        {hasDiscount && <span className="text-xs text-charcoal/40 line-through">{formatINR(product.mrp!)}</span>}
      </div>
      {error && <p className="mt-1 text-[11px] text-red-700">{error}</p>}
    </Link>
  );
}
