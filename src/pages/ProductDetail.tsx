import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart, Star, Check, ChevronRight, Truck, RotateCcw, ShieldCheck } from 'lucide-react';
import { fetchProductBySlug, fetchProductReviews, fetchProducts } from '@/lib/services';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useWishlist } from '@/lib/wishlist';
import { formatINR, pushRecentlyViewed } from '@/lib/utils';
import { ProductCard } from '@/components/ProductCard';
import { RecentlyViewed } from './RecentlyViewed';
import { Reveal } from '@/components/Reveal';
import type { Product, ProductVariant, Review } from '@/types';

export function ProductDetail() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();

  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [reviewErr, setReviewErr] = useState<string | null>(null);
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
    setRelated([]);
    setActiveImage(0);
    setVariant(null);
    setQuantity(1);
    setAdded(false);
    setError(null);
    window.scrollTo(0, 0);
    (async () => {
      try {
        const p = await fetchProductBySlug(slug);
        setProduct(p);
        if (p) {
          document.title = `${p.name} — Abhishree Enterprises`;
          const metaDesc = document.querySelector('meta[name="description"]');
          if (metaDesc && p.tagline) {
            metaDesc.setAttribute('content', `${p.name} — ${p.tagline}`);
          }
          pushRecentlyViewed(slug);
          const [allRelated, revs] = await Promise.all([
            p.categories?.slug ? fetchProducts({ categorySlug: p.categories.slug, limit: 5 }) : Promise.resolve([]),
            fetchProductReviews(p.id).catch(() => [] as Review[]),
          ]);
          setRelated(allRelated.filter((r) => r.id !== p.id).slice(0, 4));
          setReviews(revs);
          const mine = user ? revs.find((r) => r.user_id === user.id) : undefined;
          if (mine) {
            setReviewRating(mine.rating);
            setReviewComment(mine.comment ?? '');
          } else {
            setReviewRating(5);
            setReviewComment('');
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug, user]);

  const images = product?.product_images?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [];
  const variants = useMemo(
    () => product?.product_variants?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [],
    [product]
  );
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
    if (variants.length > 0 && !variant) {
      setError('Please select an option above before adding to cart.');
      return;
    }
    setAdding(true);
    setError(null);
    setAdded(false);
    try {
      await addToCart(product!, variant, quantity, null, unitPrice);
      setAdded(true);
      setTimeout(() => setAdded(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product!.slug}`));
        return;
      }
      setError(msg || 'Could not add to cart.');
    } finally {
      setAdding(false);
    }
  }

  async function handleWishlist() {
    try {
      await toggleWishlist(product!.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sign in')) {
        navigate('/login?next=' + encodeURIComponent(`/product/${product!.slug}`));
        return;
      }
      setError(msg || 'Could not update wishlist.');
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

            {Object.entries(variantGroups).map(([type, opts]) => {
              const label =
                type === 'colour' || type === 'color'
                  ? 'Colour'
                  : type.charAt(0).toUpperCase() + type.slice(1);
              return (
                <div key={type} className="mt-6">
                  <h3 className="label-field">{label}</h3>
                  <div className="flex flex-wrap gap-2">
                    {opts.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => {
                          setVariant(v);
                          setError(null);
                        }}
                        disabled={v.stock === 0}
                        className={`min-w-12 border px-4 py-2 text-sm transition-colors disabled:opacity-40 disabled:line-through ${
                          variant?.id === v.id
                            ? 'border-bronze text-bronze'
                            : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                        }`}
                      >
                        {v.name}
                        {v.price_delta > 0 && (
                          <span className="ml-1 text-[10px] text-charcoal/40">+{formatINR(v.price_delta)}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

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

      {product && (
        <section className="container-page border-t border-charcoal/10 py-14">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-2">Customer Feedback</p>
              <h2 className="font-serif text-2xl sm:text-3xl font-medium">Reviews</h2>
            </div>
            {product.review_count > 0 && product.rating != null && (
              <p className="text-sm text-charcoal/60">
                Average {product.rating} / 5 across {product.review_count} approved review{product.review_count > 1 ? 's' : ''}
              </p>
            )}
          </div>

          <div className="grid gap-10 lg:grid-cols-[360px_1fr]">
            <div className="border border-charcoal/10 bg-white p-6 h-fit">
              <h3 className="font-serif text-lg mb-4">
                {reviews.some((r) => r.user_id === user?.id) ? 'Update Your Review' : 'Write a Review'}
              </h3>
              {!user ? (
                <div className="text-sm text-charcoal/70">
                  <p>Sign in to share your experience with this product.</p>
                  <Link to={`/login?next=${encodeURIComponent(`/product/${product.slug}`)}`} className="btn-outline mt-4">
                    Sign In
                  </Link>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setReviewBusy(true);
                    setReviewErr(null);
                    setReviewMsg(null);
                    const existing = reviews.find((r) => r.user_id === user.id);
                    const payload = {
                      rating: reviewRating,
                      comment: reviewComment.trim() || null,
                      approved: false,
                    };
                    const { error: revErr } = existing
                      ? await supabase.from('reviews').update(payload).eq('id', existing.id)
                      : await supabase.from('reviews').insert({
                          ...payload,
                          product_id: product.id,
                          user_id: user.id,
                        });
                    setReviewBusy(false);
                    if (revErr) {
                      setReviewErr(revErr.message);
                      return;
                    }
                    setReviewMsg('Thank you — your review has been submitted for approval.');
                    const updated = await fetchProductReviews(product.id).catch(() => reviews);
                    setReviews(updated);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label className="label-field">Rating</label>
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setReviewRating(n)}
                          aria-label={`Rate ${n} stars`}
                          className="p-1"
                        >
                          <Star
                            size={20}
                            className={n <= reviewRating ? 'text-bronze' : 'text-charcoal/20'}
                            fill={n <= reviewRating ? 'currentColor' : 'none'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="label-field">Your Review</label>
                    <textarea
                      rows={3}
                      maxLength={800}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="How was the print quality, finish, or fit?"
                      className="input-field resize-none"
                    />
                  </div>
                  {reviewErr && <p className="text-xs text-red-700">{reviewErr}</p>}
                  {reviewMsg && <p className="text-xs text-green-800">{reviewMsg}</p>}
                  <div className="flex items-center gap-3">
                    <button type="submit" disabled={reviewBusy} className="btn-primary">
                      {reviewBusy ? 'Saving...' : reviews.some((r) => r.user_id === user.id) ? 'Update Review' : 'Submit Review'}
                    </button>
                    {reviews.some((r) => r.user_id === user.id) && (
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={async () => {
                          const mine = reviews.find((r) => r.user_id === user.id);
                          if (!mine) return;
                          setReviewBusy(true);
                          const { error: delErr } = await supabase.from('reviews').delete().eq('id', mine.id);
                          setReviewBusy(false);
                          if (delErr) {
                            setReviewErr(delErr.message);
                            return;
                          }
                          setReviewComment('');
                          setReviewRating(5);
                          setReviewMsg('Your review was deleted.');
                          setReviews((prev) => prev.filter((r) => r.id !== mine.id));
                        }}
                        className="text-xs text-red-700 hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>

            <div className="space-y-4">
              {reviews.length === 0 ? (
                <p className="text-sm text-charcoal/60">No customer reviews yet. Be the first to review this product.</p>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="border border-charcoal/10 bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex gap-0.5">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              size={13}
                              className={i < r.rating ? 'text-bronze' : 'text-charcoal/20'}
                              fill={i < r.rating ? 'currentColor' : 'none'}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-medium">{r.author_name || 'Verified Customer'}</span>
                        {!r.approved && (
                          <span className="bg-bronze/10 px-2 py-0.5 text-[10px] uppercase tracking-widest2 text-bronze-dark">
                            Pending approval
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-charcoal/50">
                        {new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    {r.comment && <p className="mt-2.5 text-sm leading-relaxed text-charcoal/75">{r.comment}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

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
