import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart, Star, Check, ChevronRight, Truck, RotateCcw, ShieldCheck } from 'lucide-react';
import { fetchProductBySlug, fetchProducts } from '@/lib/services';
import { useCart } from '@/lib/cart';
import { useWishlist } from '@/lib/wishlist';
import { useAuth } from '@/lib/auth';
import { formatINR } from '@/lib/utils';
import { ProductCard } from '@/components/ProductCard';
import { RecentlyViewed, pushRecentlyViewed } from './RecentlyViewed';
import { Reveal } from '@/components/Reveal';
import type { Product, ProductVariant } from '@/types';

export function ProductDetail() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();

  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);
  const [variant, setVariant] = useState<ProductVariant | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setProduct(null);
    window.scrollTo(0, 0);
    (async () => {
      try {
        const p = await fetchProductBySlug(slug);
        setProduct(p);
        if (p) {
          pushRecentlyViewed(slug);
          if (p.categories?.slug) {
            const all = await fetchProducts({ categorySlug: p.categories.slug });
            setRelated(all.filter((r) => r.id !== p.id).slice(0, 4));
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  const images = product?.product_images?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [];
  const variants = product?.product_variants?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [];
  const variantGroups = useMemo(() => {
    const groups: Record<string, ProductVariant[]> = {};
    variants.forEach((v) => {
      (groups[v.option_type] ??= []).push(v);
    });
    return groups;
  }, [variants]);

  if (loading) {
    return (
      <div className="container-page grid gap-10 py-14 lg:grid-cols-2">
        <div className="aspect-[4/5] animate-pulse bg-beige" />
        <div className="space-y-4 py-4">
          <div className="h-8 w-2/3 animate-pulse bg-beige" />
          <div className="h-4 w-1/3 animate-pulse bg-beige" />
          <div className="h-40 w-full animate-pulse bg-beige" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Product not found</h1>
        <p className="mt-3 text-sm text-charcoal/60">It may have been archived or the link is incorrect.</p>
        <Link to="/shop" className="btn-primary mt-8">Back to Shop</Link>
      </div>
    );
  }

  const hasDiscount = product.mrp != null && product.mrp > product.base_price;
  const unitPrice = product.base_price + (variant?.price_delta ?? 0);
  const inWishlist = isInWishlist(product.id);
  const effectiveStock = variant ? variant.stock : product.stock;

  async function handleAdd() {
    setAdding(true);
    setError(null);
    setAdded(false);
    try {
      await addToCart(product!, variant, quantity, null, unitPrice);
      setAdded(true);
      setTimeout(() => setAdded(false), 3000);
    } catch (err: any) {
      if (err?.message?.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product!.slug}`));
        return;
      }
      setError(err?.message ?? 'Could not add to cart.');
    } finally {
      setAdding(false);
    }
  }

  async function handleWishlist() {
    try {
      await toggleWishlist(product!.id);
    } catch (err: any) {
      if (err?.message?.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product!.slug}`));
        return;
      }
      setError(err?.message ?? 'Could not update wishlist.');
    }
  }

  return (
    <div>
      <div className="container-page py-6">
        <nav className="mb-8 flex items-center gap-2 text-[11px] uppercase tracking-widest2 text-charcoal/50">
          <Link to="/" className="hover:text-bronze transition-colors">Home</Link>
          <ChevronRight size={12} />
          <Link to="/shop" className="hover:text-bronze transition-colors">Shop</Link>
          {product.categories && (
            <>
              <ChevronRight size={12} />
              <Link to={`/shop?category=${product.categories.slug}`} className="hover:text-bronze transition-colors">
                {product.categories.name}
              </Link>
            </>
          )}
        </nav>

        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          {/* Gallery */}
          <div className="flex flex-col-reverse gap-4 sm:flex-row">
            <div className="flex gap-3 sm:flex-col">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  onClick={() => setActiveImage(i)}
                  className={`aspect-square w-16 shrink-0 overflow-hidden border transition-colors sm:w-20 ${
                    activeImage === i ? 'border-bronze' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img.url} alt={img.alt_text ?? ''} className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
            <div className="aspect-[4/5] flex-1 overflow-hidden bg-beige">
              {images[activeImage] && (
                <img
                  src={images[activeImage].url}
                  alt={images[activeImage].alt_text ?? product.name}
                  className="h-full w-full object-cover animate-fade-in"
                />
              )}
            </div>
          </div>

          {/* Info */}
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium leading-tight">{product.name}</h1>
            {product.tagline && <p className="mt-3 text-[15px] text-charcoal/60">{product.tagline}</p>}

            {product.review_count > 0 && product.rating != null && (
              <div className="mt-4 flex items-center gap-1.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    size={15}
                    className={i < Math.round(product.rating!) ? 'text-bronze' : 'text-charcoal/20'}
                    fill={i < Math.round(product.rating!) ? 'currentColor' : 'none'}
                  />
                ))}
                <span className="ml-1 text-xs text-charcoal/50">
                  {product.rating} · {product.review_count} reviews
                </span>
              </div>
            )}

            <div className="mt-6 flex items-baseline gap-3">
              <span className="font-serif text-2xl">{formatINR(unitPrice)}</span>
              {hasDiscount && <span className="text-sm text-charcoal/40 line-through">{formatINR(product.mrp!)}</span>}
              {hasDiscount && (
                <span className="bg-bronze/10 px-2 py-1 text-[10px] uppercase tracking-widest2 text-bronze-dark">
                  Save {Math.round(((product.mrp! - product.base_price) / product.mrp!) * 100)}%
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-charcoal/50">Inclusive of all taxes</p>

            {variantGroups.color && (
              <div className="mt-7">
                <h3 className="label-field">Colour</h3>
                <div className="flex flex-wrap gap-2">
                  {variantGroups.color.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => setVariant(v)}
                      className={`border px-4 py-2 text-sm transition-colors ${
                        variant?.id === v.id ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                      }`}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {variantGroups.size && (
              <div className="mt-6">
                <h3 className="label-field">Size</h3>
                <div className="flex flex-wrap gap-2">
                  {variantGroups.size.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => setVariant(v)}
                      className={`min-w-12 border px-4 py-2 text-sm transition-colors ${
                        variant?.id === v.id ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                      }`}
                    >
                      {v.name}
                      {v.price_delta > 0 && <span className="ml-1 text-[10px] text-charcoal/40">+{formatINR(v.price_delta)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {variantGroups.capacity && (
              <div className="mt-6">
                <h3 className="label-field">Capacity</h3>
                <div className="flex flex-wrap gap-2">
                  {variantGroups.capacity.map((v) => (
                    <button
                      key={v.id}
                      onClick={() => setVariant(v)}
                      className={`border px-4 py-2 text-sm transition-colors ${
                        variant?.id === v.id ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                      }`}
                    >
                      {v.name}
                      {v.price_delta > 0 && <span className="ml-1 text-[10px] text-charcoal/40">+{formatINR(v.price_delta)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-7 flex items-center gap-5">
              <div className="flex items-center border border-charcoal/20">
                <button onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="px-4 py-3 text-charcoal/60 hover:text-charcoal" aria-label="Decrease quantity">−</button>
                <span className="w-8 text-center text-sm">{quantity}</span>
                <button onClick={() => setQuantity((q) => q + 1)} className="px-4 py-3 text-charcoal/60 hover:text-charcoal" aria-label="Increase quantity">+</button>
              </div>
              <p className={`text-xs ${effectiveStock > 0 ? 'text-charcoal/50' : 'text-red-700'}`}>
                {effectiveStock > 0 ? `${effectiveStock} in stock` : 'Currently sold out'}
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              {product.customizable ? (
                <Link to={`/customize/${product.slug}`} className="btn-primary flex-1 sm:flex-none">
                  Customize This Product
                </Link>
              ) : null}
              <button onClick={handleAdd} disabled={adding || effectiveStock === 0} className="btn-outline flex-1 sm:flex-none">
                {added ? <><Check size={15} /> Added</> : adding ? 'Adding...' : 'Add to Cart'}
              </button>
              <button
                onClick={handleWishlist}
                aria-label="Toggle wishlist"
                className={`flex h-[50px] w-[50px] items-center justify-center border transition-colors ${
                  inWishlist ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal hover:border-charcoal'
                }`}
              >
                <Heart size={17} fill={inWishlist ? 'currentColor' : 'none'} strokeWidth={1.5} />
              </button>
            </div>
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

            <div className="mt-8 grid grid-cols-3 gap-3 border-t border-charcoal/10 pt-7">
              {[
                { icon: Truck, label: 'Ships in 2-3 days' },
                { icon: RotateCcw, label: '7-day returns' },
                { icon: ShieldCheck, label: 'Secure payments' },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center gap-2 text-[11px] text-charcoal/60">
                  <Icon size={15} className="shrink-0 text-bronze" strokeWidth={1.5} />
                  {label}
                </div>
              ))}
            </div>

            {product.description && (
              <div className="mt-8 border-t border-charcoal/10 pt-7">
                <h3 className="font-serif text-lg mb-3">Description</h3>
                <p className="text-sm leading-relaxed text-charcoal/70">{product.description}</p>
              </div>
            )}

            {product.specifications && (
              <div className="mt-7">
                <h3 className="font-serif text-lg mb-3">Specifications</h3>
                <p className="whitespace-pre-line text-sm leading-relaxed text-charcoal/70">{product.specifications}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="container-page py-14">
          <Reveal>
            <h2 className="font-serif text-2xl sm:text-3xl font-medium mb-8">You May Also Like</h2>
          </Reveal>
          <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
            {related.map((p, i) => (
              <Reveal key={p.id} delay={i * 50}>
                <ProductCard product={p} />
              </Reveal>
            ))}
          </div>
        </section>
      )}

      <RecentlyViewed />
    </div>
  );
}
