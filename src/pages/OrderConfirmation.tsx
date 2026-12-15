import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Package, MessageCircle, XCircle, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { invokeRazorpay, openRazorpayCheckout } from '@/lib/razorpay';
import { formatINR } from '@/lib/utils';
import type { Order } from '@/types';

export function OrderConfirmation() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [params, setParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (authLoading) return;
    if (!user || !orderNumber) {
      setOrder(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_number', orderNumber)
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) console.error('Failed to load order', error);
      setOrder((data as Order | null) ?? null);
    } finally {
      setLoading(false);
    }
  }, [authLoading, user, orderNumber]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  async function handleCompletePayment() {
    if (!order) return;
    setPaying(true);
    setPaymentError(null);
    try {
      await openRazorpayCheckout({
        orderNumber: order.order_number,
        prefill: {
          name: order.shipping_address?.fullName,
          email: order.shipping_address?.email,
          contact: order.shipping_address?.phone?.replace(/\s|-/g, ''),
        },
        onVerified: async () => {
          setParams({}, { replace: true });
          await loadOrder();
        },
        onGatewayUnavailable: () => {
          setPaymentError('Payment gateway is not configured yet. Please pay via WhatsApp or place a COD order.');
        },
        onFailed: (msg) => {
          setPaymentError(msg);
        },
        onCancelled: () => {
          setPaymentError('Payment was cancelled. You can try again before the reservation expires.');
        },
      });
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Could not open payment checkout.');
    } finally {
      setPaying(false);
    }
  }

  async function handleCancelOrder() {
    if (!order) return;
    setCancelling(true);
    setPaymentError(null);
    try {
      const res = await invokeRazorpay('cancel', { orderNumber: order.order_number });
      if (!res.ok) {
        throw new Error(res.data?.error || 'Could not cancel order.');
      }
      await loadOrder();
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setCancelling(false);
    }
  }

  if (loading || authLoading) {
    return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  }

  if (!user) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Order Confirmation</h1>
        <p className="mt-3 text-sm text-charcoal/60">Sign in to view your order details.</p>
        <Link
          to={`/login?next=${encodeURIComponent(`/order-confirmation/${orderNumber ?? ''}`)}`}
          className="btn-primary mt-8"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const paymentPending = params.get('payment') === 'pending-gateway';
  const isCancelled = order?.status === 'Cancelled';
  const canRetryRazorpay =
    order &&
    order.payment_method === 'razorpay' &&
    order.status === 'Pending' &&
    order.payment_status !== 'paid';

  return (
    <div className="container-page max-w-2xl py-14 sm:py-20">
      <div className="text-center">
        {isCancelled ? (
          <XCircle size={48} strokeWidth={1.2} className="mx-auto text-red-700" />
        ) : (
          <CheckCircle2 size={48} strokeWidth={1.2} className="mx-auto text-bronze" />
        )}
        <h1 className="mt-6 font-serif text-3xl sm:text-4xl font-medium">
          {isCancelled ? 'Order cancelled' : 'Thank you for your order'}
        </h1>
        {order ? (
          isCancelled ? (
            <p className="mt-3 text-sm text-charcoal/60">
              Order <span className="font-medium text-charcoal">{order.order_number}</span> was cancelled
              {order.payment_status === 'expired' ? ' after the payment reservation expired' : ''}. Reserved items have
              been released back to stock.
            </p>
          ) : (
            <p className="mt-3 text-sm text-charcoal/60">
              Order <span className="font-medium text-charcoal">{order.order_number}</span> has been received. Our team
              will confirm it shortly and begin customization.
            </p>
          )
        ) : (
          <p className="mt-3 text-sm text-charcoal/60">
            Your order has been received. You can view it under My Orders once processed.
          </p>
        )}
      </div>

      {paymentPending && canRetryRazorpay && (
        <div className="mt-8 border border-bronze/40 bg-bronze/5 p-5 text-sm leading-relaxed text-charcoal/70">
          Online payment is not yet active on the store — your order is saved with a pending payment. You can complete
          payment via our payment link on WhatsApp, or place a Cash on Delivery order instead.
        </div>
      )}

      {canRetryRazorpay && !paymentPending && (
        <div className="mt-8 border border-bronze/40 bg-bronze/5 p-5 text-sm leading-relaxed text-charcoal/70">
          <p>
            Payment is currently <span className="font-medium text-charcoal">{order.payment_status}</span>. Complete
            your payment within the 15-minute reservation window to confirm your order.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button onClick={handleCompletePayment} disabled={paying || cancelling} className="btn-primary">
              {paying ? <Loader2 size={15} className="animate-spin" /> : 'Complete Payment'}
            </button>
            <button onClick={handleCancelOrder} disabled={paying || cancelling} className="btn-outline">
              {cancelling ? <Loader2 size={15} className="animate-spin" /> : 'Cancel Order'}
            </button>
          </div>
          {paymentError && <p className="mt-3 text-sm text-red-700">{paymentError}</p>}
        </div>
      )}

      {order && (
        <div className="mt-10 border border-charcoal/10 bg-white p-7">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-widest2 text-charcoal/50">Order</p>
              <p className="font-serif text-lg">{order.order_number}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-widest2 text-charcoal/50">Total</p>
              <p className="font-serif text-lg">{formatINR(order.total)}</p>
            </div>
          </div>
          <div className="space-y-4">
            {order.order_items?.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-4 text-sm">
                <div>
                  <p>{item.product_name}{item.variant_name ? ` · ${item.variant_name}` : ''}</p>
                  <p className="text-xs text-charcoal/50">
                    Qty {item.quantity}{item.customization ? ' · Customized' : ''}
                  </p>
                </div>
                <p>{formatINR(item.unit_price * item.quantity)}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 border-t border-charcoal/10 pt-5 text-sm">
            <p className="flex items-center gap-2 text-charcoal/70">
              <Package size={15} className="text-bronze" />
              Delivering to {order.shipping_address?.city}, {order.shipping_address?.state} — {order.shipping_address?.pincode}
            </p>
            <p className="mt-2 text-xs text-charcoal/50">
              Payment: {order.payment_method === 'cod' ? 'Cash on Delivery' : 'UPI / Card (Razorpay)'} · Status: {order.payment_status}
            </p>
          </div>
        </div>
      )}

      <div className="mt-10 flex flex-wrap justify-center gap-4">
        <Link to="/orders" className="btn-primary">Track My Orders</Link>
        <Link to="/shop" className="btn-outline">Continue Shopping</Link>
        <a
          href="https://wa.me/919876543210"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline"
        >
          <MessageCircle size={15} /> WhatsApp Us
        </a>
      </div>
    </div>
  );
}
