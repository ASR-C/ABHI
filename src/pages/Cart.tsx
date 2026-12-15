import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Minus, Plus, ArrowRight, Tag, Truck } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { useAuth } from '@/lib/auth';
import { fetchCoupons, hasActiveNonCancelledOrders, validateCouponForSubtotal } from '@/lib/services';
import { formatINR, discountFor, gstOn } from '@/lib/utils';
import type { Coupon } from '@/types';

export function Cart() {
  const { items, loading, removeFromCart, updateQuantity, subtotal } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [code, setCode] = useState('');
  const [applied, setApplied] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const [hasPriorOrder, setHasPriorOrder] = useState(false);

  async function handleQuantityChange(itemId: string, nextQty: number) {
    setCartError(null);
    try {
      await updateQuantity(itemId, nextQty);
    } catch (err: unknown) {
      setCartError(err instanceof Error ? err.message : 'Could not update item quantity.');
    }
  }

  async function handleRemove(itemId: string) {
    setCartError(null);
    try {
      await removeFromCart(itemId);
    } catch (err: unknown) {
      setCartError(err instanceof Error ? err.message : 'Could not remove item from cart.');
    }
  }

  useEffect(() => {
    fetchCoupons().then(setCoupons).catch(() => null);
  }, []);

  useEffect(() => {
    if (!user) return;
    hasActiveNonCancelledOrders(user.id).then(setHasPriorOrder).catch(() => null);
  }, [user]);

  const discount = applied ? discountFor(applied, subtotal) : 0;
  const afterDiscount = subtotal - discount;
  const shipping = afterDiscount >= 999 ? 0 : afterDiscount > 0 ? 79 : 0;
  const tax = gstOn(afterDiscount);
  const total = afterDiscount + shipping + tax;

  function applyCoupon() {
    const found = coupons.find((c) => c.code.toLowerCase() === code.trim().toLowerCase() && c.active);
    const err = validateCouponForSubtotal(found, subtotal, hasPriorOrder);
    if (err) {
      setCouponError(err);
      setApplied(null);
      return;
    }
    setApplied(found!);
    setCouponError(null);
  }

  if (!user) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Your Cart</h1>
        <p className="mt-3 text-sm text-charcoal/60">Sign in to see the items you have saved.</p>
        <Link to="/login?next=/cart" className="btn-primary mt-8">Sign In</Link>
      </div>
    );
  }

  if (loading) {
    return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  }

  if (items.length === 0) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Your cart is empty</h1>
        <p className="mt-3 text-sm text-charcoal/60">Something personalized would look good in here.</p>
        <Link to="/shop" className="btn-primary mt-8">Start Shopping</Link>
      </div>
    );
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium mb-10">Your Cart</h1>

      <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
        {/* Items */}
        <div className="divide-y divide-charcoal/10 border-y border-charcoal/10">
          {items.map((item) => {
            const img = item.product?.product_images?.[0]?.url;
            const variantLabel = item.variant?.name;
            return (
              <div key={item.id} className="flex gap-5 py-6">
                <Link to={`/product/${item.product?.slug ?? ''}`} className="h-28 w-24 shrink-0 overflow-hidden bg-beige">
                  {img && <img src={img} alt={item.product?.name ?? ''} loading="lazy" className="h-full w-full object-cover" />}
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <Link to={`/product/${item.product?.slug ?? ''}`} className="font-serif text-base leading-snug hover:text-bronze transition-colors">
                        {item.product?.name}
                      </Link>
                      {variantLabel && <p className="mt-0.5 text-xs text-charcoal/50">{variantLabel}</p>}
                      {item.customization && (item.customization.imageUrls?.length > 0 || item.customization.text) && (
                        <div className="mt-2 flex items-center gap-2">
                          {item.customization.imageUrls?.[0] && (
                            <img src={item.customization.imageUrls[0]} alt="Custom design" className="h-9 w-9 border border-charcoal/15 object-cover" />
                          )}
                          {item.customization.text && (
                            <span className="max-w-40 truncate text-[11px] text-charcoal/50">"{item.customization.text}"</span>
                          )}
                          <span className="bg-bronze/10 px-1.5 py-0.5 text-[9px] uppercase tracking-widest2 text-bronze-dark">Custom</span>
                        </div>
                      )}
                    </div>
                    <p className="shrink-0 text-sm font-medium">{formatINR(item.unit_price * item.quantity)}</p>
                  </div>

                  <div className="mt-auto flex items-center justify-between pt-3">
                    <div className="flex items-center border border-charcoal/20">
                      <button
                        onClick={() => handleQuantityChange(item.id, item.quantity - 1)}
                        disabled={item.quantity <= 1}
                        className="px-3 py-2 text-charcoal/60 hover:text-charcoal disabled:opacity-30"
                        aria-label="Decrease"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-8 text-center text-sm">{item.quantity}</span>
                      <button onClick={() => handleQuantityChange(item.id, item.quantity + 1)} className="px-3 py-2 text-charcoal/60 hover:text-charcoal" aria-label="Increase">
                        <Plus size={13} />
                      </button>
                    </div>
                    <button
                      onClick={() => handleRemove(item.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-widest2 text-charcoal/50 hover:text-red-700 transition-colors"
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary */}
        <aside className="h-fit bg-ivory-dark p-7 lg:sticky lg:top-28">
          <h2 className="font-serif text-xl mb-6">Order Summary</h2>

          <div className="mb-6">
            <label className="label-field flex items-center gap-1.5"><Tag size={12} /> Coupon Code</label>
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. WELCOME10"
                className="input-field"
              />
              <button onClick={applyCoupon} className="btn-outline px-5">Apply</button>
            </div>
            {couponError && <p className="mt-2 text-xs text-red-700">{couponError}</p>}
            {applied && (
              <p className="mt-2 text-xs text-green-800">
                {applied.code} applied — you save {formatINR(discount)}.
              </p>
            )}
            {coupons.length > 0 && (
              <p className="mt-2 text-[11px] text-charcoal/50">
                Available: {coupons.map((c) => c.code).join(', ')}
              </p>
            )}
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-charcoal/60">Subtotal</dt>
              <dd>{formatINR(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-green-800">
                <dt>Discount</dt>
                <dd>−{formatINR(discount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="flex items-center gap-1.5 text-charcoal/60"><Truck size={13} /> Shipping</dt>
              <dd>{shipping === 0 ? <span className="text-green-800">Free</span> : formatINR(shipping)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-charcoal/60">GST (5%)</dt>
              <dd>{formatINR(tax)}</dd>
            </div>
            <div className="flex justify-between border-t border-charcoal/10 pt-3 font-serif text-lg">
              <dt>Total</dt>
              <dd>{formatINR(total)}</dd>
            </div>
          </dl>

          {cartError && <p className="mb-4 text-xs text-red-700">{cartError}</p>}
          <button
            onClick={() => navigate(applied ? `/checkout?coupon=${encodeURIComponent(applied.code)}` : '/checkout')}
            className="btn-primary mt-7 w-full"
          >
            Proceed to Checkout <ArrowRight size={15} />
          </button>
          <p className="mt-4 text-center text-[11px] text-charcoal/50">
            Free shipping on orders above ₹999 · COD & UPI accepted
          </p>
        </aside>
      </div>
    </div>
  );
}
