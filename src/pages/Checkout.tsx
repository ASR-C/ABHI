import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, CreditCard, Banknote, Smartphone, Loader2 } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { fetchCoupons, hasActiveNonCancelledOrders, validateCouponForSubtotal } from '@/lib/services';
import { invokeRazorpay, openRazorpayCheckout } from '@/lib/razorpay';
import { formatINR, isValidEmail, isValidIndianMobile, isValidPincode, gstOn, discountFor } from '@/lib/utils';
import type { Address, CartItem, Coupon, OrderAddress } from '@/types';

type PendingOrderSnapshot = {
  id: string;
  order_number: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
};

export function Checkout() {
  const { items, subtotal, clearCart, loading } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialCoupon = params.get('coupon')?.trim().toUpperCase() ?? '';

  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [address, setAddress] = useState<OrderAddress>({
    fullName: '', phone: '', email: '', line1: '', line2: '', city: '', state: '', pincode: '',
  });
  const [saveAddress, setSaveAddress] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cod'>('razorpay');
  const [placing, setPlacing] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<PendingOrderSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [code, setCode] = useState(initialCoupon);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [hasPriorOrder, setHasPriorOrder] = useState(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const [{ data: addrs }, { data: profile }, prior] = await Promise.all([
        supabase.from('addresses').select('*').eq('user_id', user.id).order('is_default', { ascending: false }),
        supabase.from('profiles').select('full_name, phone, email').eq('id', user.id).maybeSingle(),
        hasActiveNonCancelledOrders(user.id),
      ]);
      setHasPriorOrder(prior);
      if (addrs) setSavedAddresses(addrs);
      if (profile) {
        setAddress((a) => ({
          ...a,
          fullName: a.fullName || profile.full_name || '',
          phone: a.phone || profile.phone || '',
          email: a.email || profile.email || '',
        }));
      }
    })();
  }, [user]);

  useEffect(() => {
    fetchCoupons().then(setCoupons).catch(() => null);
  }, []);

  useEffect(() => {
    if (!initialCoupon || coupons.length === 0 || applied) return;
    const found = coupons.find((c) => c.code.toLowerCase() === initialCoupon.toLowerCase() && c.active);
    if (found && subtotal >= found.min_order_value) {
      setApplied(found);
      setCouponError(null);
    }
  }, [initialCoupon, coupons, subtotal, applied]);

  useEffect(() => {
    if (applied && subtotal < applied.min_order_value) {
      setApplied(null);
    }
  }, [applied, subtotal]);

  const discount = applied ? discountFor(applied, subtotal) : 0;
  const afterDiscount = subtotal - discount;
  const shipping = afterDiscount >= 999 ? 0 : 79;
  const tax = gstOn(afterDiscount);
  const total = afterDiscount + shipping + tax;

  function validate(): string | null {
    if (!address.fullName.trim()) return 'Please enter the full name for delivery.';
    if (!isValidIndianMobile(address.phone)) return 'Please enter a valid 10-digit Indian mobile number.';
    if (!isValidEmail(address.email)) return 'Please enter a valid email address.';
    if (!address.line1.trim()) return 'Please enter the address line.';
    if (!address.city.trim()) return 'Please enter the city.';
    if (!address.state.trim()) return 'Please enter the state.';
    if (!isValidPincode(address.pincode)) return 'Please enter a valid 6-digit PIN code.';
    if (paymentMethod === 'cod' && total > 5000) {
      return 'Cash on Delivery is available for orders up to ₹5,000. Please choose UPI / Card via Razorpay.';
    }
    return null;
  }

  function applyCoupon() {
    const trimmed = code.trim();
    if (!trimmed) {
      setApplied(null);
      setCouponError(null);
      return;
    }
    const found = coupons.find((c) => c.code.toLowerCase() === trimmed.toLowerCase() && c.active);
    const err = validateCouponForSubtotal(found, subtotal, hasPriorOrder);
    if (err) {
      setApplied(null);
      setCouponError(err);
      return;
    }
    setApplied(found!);
    setCouponError(null);
  }

  async function launchRazorpay(order: { id: string; order_number: string }) {
    setPlacing(true);
    setError(null);
    try {
      await openRazorpayCheckout({
        orderNumber: order.order_number,
        prefill: {
          name: address.fullName,
          email: address.email,
          contact: address.phone.replace(/\s|-/g, ''),
        },
        onVerifyingChange: setVerifyingPayment,
        onVerified: () => {
          navigate(`/order-confirmation/${order.order_number}`);
        },
        onGatewayUnavailable: () => {
          navigate(`/order-confirmation/${order.order_number}?payment=pending-gateway`);
        },
        onFailed: (msg) => {
          setError(msg);
          setPlacing(false);
        },
        onCancelled: () => {
          setError(
            `Payment was cancelled for order ${order.order_number}. Your items are reserved for 15 minutes — retry payment or cancel this order.`
          );
          setPlacing(false);
        },
      });
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Could not start Razorpay checkout. Please try again.');
    } finally {
      setPlacing(false);
    }
  }

  async function cancelPendingOrder() {
    if (!pendingOrder) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await invokeRazorpay('cancel', { orderNumber: pendingOrder.order_number });
      if (!res.ok) {
        throw new Error(res.data?.error || 'Could not cancel order.');
      }
      navigate(`/order-confirmation/${pendingOrder.order_number}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not cancel the order.');
    } finally {
      setCancelling(false);
    }
  }

  async function placeOrder() {
    if (pendingOrder) {
      await launchRazorpay(pendingOrder);
      return;
    }
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setPlacing(true);
    setError(null);
    const attemptSig = JSON.stringify({
      items: items.map((i) => `${i.id}:${i.quantity}`),
      paymentMethod,
      coupon: applied?.code ?? null,
      address,
    });
    if (!idempotencyRef.current || idempotencyRef.current.signature !== attemptSig) {
      idempotencyRef.current = { signature: attemptSig, key: crypto.randomUUID() };
    }
    try {
      const { data: orderRows, error: orderError } = await supabase.rpc('create_order', {
        p_shipping_address: address,
        p_payment_method: paymentMethod,
        p_coupon_code: applied?.code ?? null,
        p_idempotency_key: idempotencyRef.current.key,
      });
      if (orderError) throw orderError;
      const order = (Array.isArray(orderRows) ? orderRows[0] : orderRows) as
        | { id: string; order_number: string }
        | undefined;
      if (!order?.order_number) {
        throw new Error('Could not create order. Please try again.');
      }
      idempotencyRef.current = null;

      if (saveAddress) {
        const { error: addrErr } = await supabase.from('addresses').insert({
          full_name: address.fullName,
          phone: address.phone,
          line1: address.line1,
          line2: address.line2 || null,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
        });
        if (addrErr) {
          console.error('Failed to save address', addrErr);
        }
      }

      if (paymentMethod === 'razorpay') {
        const snapshot: PendingOrderSnapshot = {
          id: order.id,
          order_number: order.order_number,
          items,
          subtotal,
          discount,
          shipping,
          tax,
          total,
        };
        setPendingOrder(snapshot);
        await clearCart();
        await launchRazorpay(order);
      } else {
        await clearCart();
        navigate(`/order-confirmation/${order.order_number}`);
      }
    } catch (err: unknown) {
      console.error(err);
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not place the order. Please try again.';
      setError(msg);
      setPlacing(false);
    }
  }

  if (!user) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Checkout</h1>
        <p className="mt-3 text-sm text-charcoal/60">Sign in to complete your order.</p>
        <Link to="/login?next=/checkout" className="btn-primary mt-8">Sign In</Link>
      </div>
    );
  }

  if (!loading && items.length === 0 && !pendingOrder) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Your cart is empty</h1>
        <Link to="/shop" className="btn-primary mt-8">Start Shopping</Link>
      </div>
    );
  }

  const displayItems = pendingOrder ? pendingOrder.items : items;
  const displaySubtotal = pendingOrder ? pendingOrder.subtotal : subtotal;
  const displayDiscount = pendingOrder ? pendingOrder.discount : discount;
  const displayShipping = pendingOrder ? pendingOrder.shipping : shipping;
  const displayTax = pendingOrder ? pendingOrder.tax : tax;
  const displayTotal = pendingOrder ? pendingOrder.total : total;

  const input = (key: keyof OrderAddress, label: string, props: Record<string, unknown> = {}) => (
    <div>
      <label className="label-field">{label}</label>
      <input
        value={address[key]}
        disabled={Boolean(pendingOrder)}
        onChange={(e) => setAddress((a) => ({ ...a, [key]: e.target.value }))}
        className="input-field disabled:opacity-60"
        {...props}
      />
    </div>
  );

  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium mb-10">Checkout</h1>

      <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
        <div className="space-y-10">
          {/* Contact + address */}
          <section>
            <h2 className="font-serif text-xl mb-6">Delivery Details</h2>
            {savedAddresses.length > 0 && !pendingOrder && (
              <div className="mb-6 space-y-2">
                <p className="label-field">Saved addresses</p>
                {savedAddresses.map((a) => (
                  <button
                    key={a.id}
                    onClick={() =>
                      setAddress({
                        fullName: a.full_name,
                        phone: a.phone,
                        email: address.email,
                        line1: a.line1,
                        line2: a.line2 ?? '',
                        city: a.city,
                        state: a.state,
                        pincode: a.pincode,
                      })
                    }
                    className="block w-full border border-charcoal/15 bg-white p-4 text-left text-sm hover:border-bronze transition-colors"
                  >
                    <span className="font-medium">{a.full_name}</span> · {a.phone}
                    <span className="block text-charcoal/60 mt-0.5">
                      {a.line1}, {a.city}, {a.state} {a.pincode}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              {input('fullName', 'Full Name')}
              {input('phone', 'Mobile Number', { inputMode: 'numeric', maxLength: 10, placeholder: '10-digit mobile' })}
              {input('email', 'Email Address', { type: 'email' })}
              {input('pincode', 'PIN Code', { inputMode: 'numeric', maxLength: 6 })}
              <div className="sm:col-span-2">{input('line1', 'Address Line 1', { placeholder: 'House / Flat / Street' })}</div>
              <div className="sm:col-span-2">{input('line2', 'Address Line 2 (optional)')}</div>
              {input('city', 'City')}
              {input('state', 'State')}
            </div>
            <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-sm text-charcoal/80">
              <input
                type="checkbox"
                checked={saveAddress}
                disabled={Boolean(pendingOrder)}
                onChange={(e) => setSaveAddress(e.target.checked)}
                className="h-4 w-4 accent-[#A67C52]"
              />
              Save this address to my account
            </label>
          </section>

          {/* Payment */}
          <section>
            <h2 className="font-serif text-xl mb-6">Payment Method</h2>
            <div className="space-y-3">
              <button
                onClick={() => setPaymentMethod('razorpay')}
                disabled={Boolean(pendingOrder)}
                className={`flex w-full items-center gap-4 border p-5 text-left transition-colors disabled:opacity-70 ${
                  paymentMethod === 'razorpay' ? 'border-bronze' : 'border-charcoal/15 hover:border-charcoal'
                }`}
              >
                <Smartphone size={20} strokeWidth={1.4} className="text-bronze" />
                <div className="flex-1">
                  <p className="text-sm font-medium">UPI / Card via Razorpay</p>
                  <p className="text-xs text-charcoal/60">Pay securely with any UPI app, debit or credit card</p>
                </div>
                {paymentMethod === 'razorpay' && <Check size={16} className="text-bronze" />}
              </button>
              <button
                onClick={() => setPaymentMethod('cod')}
                disabled={Boolean(pendingOrder)}
                className={`flex w-full items-center gap-4 border p-5 text-left transition-colors disabled:opacity-70 ${
                  paymentMethod === 'cod' ? 'border-bronze' : 'border-charcoal/15 hover:border-charcoal'
                }`}
              >
                <Banknote size={20} strokeWidth={1.4} className="text-bronze" />
                <div className="flex-1">
                  <p className="text-sm font-medium">Cash on Delivery</p>
                  <p className="text-xs text-charcoal/60">Pay when your order arrives (up to ₹5,000)</p>
                </div>
                {paymentMethod === 'cod' && <Check size={16} className="text-bronze" />}
              </button>
            </div>
            {paymentMethod === 'razorpay' && (
              <p className="mt-4 border border-charcoal/15 bg-white p-4 text-xs leading-relaxed text-charcoal/60">
                <CreditCard size={13} className="mr-1.5 inline" />
                Razorpay Checkout opens securely for UPI, debit/credit card, and netbanking after you click Place Order.
                Unpaid Razorpay orders hold inventory for 15 minutes before releasing automatically.
              </p>
            )}
          </section>
        </div>

        {/* Summary */}
        <aside className="h-fit bg-ivory-dark p-7 lg:sticky lg:top-28">
          <h2 className="font-serif text-xl mb-6">Order Summary</h2>
          <div className="mb-6 max-h-64 space-y-4 overflow-y-auto pr-1">
            {displayItems.map((item) => (
              <div key={item.id} className="flex gap-3">
                <div className="h-14 w-12 shrink-0 overflow-hidden bg-beige">
                  {item.product?.product_images?.[0]?.url && (
                    <img src={item.product.product_images[0].url} alt="" className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{item.product?.name}</p>
                  <p className="text-xs text-charcoal/50">
                    {item.variant?.name ? `${item.variant.name} · ` : ''}Qty {item.quantity}
                    {item.customization && ' · Custom'}
                  </p>
                </div>
                <p className="text-sm">{formatINR(item.unit_price * item.quantity)}</p>
              </div>
            ))}
          </div>

          {!pendingOrder && (
            <div className="mb-6">
              <label className="label-field">Coupon Code</label>
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. FESTIVE15" className="input-field" />
                <button onClick={applyCoupon} className="btn-outline px-5">Apply</button>
              </div>
              {couponError && <p className="mt-2 text-xs text-red-700">{couponError}</p>}
              {applied && <p className="mt-2 text-xs text-green-800">{applied.code} applied.</p>}
            </div>
          )}

          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-charcoal/60">Subtotal</dt><dd>{formatINR(displaySubtotal)}</dd></div>
            {displayDiscount > 0 && (
              <div className="flex justify-between text-green-800"><dt>Discount</dt><dd>−{formatINR(displayDiscount)}</dd></div>
            )}
            <div className="flex justify-between"><dt className="text-charcoal/60">Shipping</dt><dd>{displayShipping === 0 ? <span className="text-green-800">Free</span> : formatINR(displayShipping)}</dd></div>
            <div className="flex justify-between"><dt className="text-charcoal/60">GST (5%)</dt><dd>{formatINR(displayTax)}</dd></div>
            <div className="flex justify-between border-t border-charcoal/10 pt-3 font-serif text-lg"><dt>Total</dt><dd>{formatINR(displayTotal)}</dd></div>
          </dl>

          {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
          {pendingOrder ? (
            <div className="mt-7 space-y-3">
              <p className="text-xs text-charcoal/60">
                Order <span className="font-medium text-charcoal">{pendingOrder.order_number}</span> is awaiting payment.
              </p>
              <button
                onClick={() => launchRazorpay(pendingOrder)}
                disabled={placing || verifyingPayment || cancelling}
                className="btn-primary w-full"
              >
                {verifyingPayment ? (
                  <><Loader2 size={15} className="animate-spin" /> Verifying Payment...</>
                ) : placing ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  'Retry Payment'
                )}
              </button>
              <button
                onClick={cancelPendingOrder}
                disabled={placing || verifyingPayment || cancelling}
                className="btn-outline w-full"
              >
                {cancelling ? <Loader2 size={15} className="animate-spin" /> : 'Cancel Order'}
              </button>
            </div>
          ) : (
            <button onClick={placeOrder} disabled={placing || verifyingPayment} className="btn-primary mt-7 w-full">
              {placing || verifyingPayment ? <Loader2 size={15} className="animate-spin" /> : 'Place Order'}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
