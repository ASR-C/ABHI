import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Package, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatINR } from '@/lib/utils';
import type { Order } from '@/types';

export function OrderConfirmation() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user || !orderNumber) return;
    (async () => {
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_number', orderNumber)
        .eq('user_id', user.id)
        .maybeSingle();
      setOrder(data as Order | null);
      setLoading(false);
    })();
  }, [user, orderNumber]);

  if (loading) {
    return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  }

  const paymentPending = params.get('payment') === 'pending-gateway';

  return (
    <div className="container-page max-w-2xl py-14 sm:py-20">
      <div className="text-center">
        <CheckCircle2 size={48} strokeWidth={1.2} className="mx-auto text-bronze" />
        <h1 className="mt-6 font-serif text-3xl sm:text-4xl font-medium">Thank you for your order</h1>
        {order ? (
          <p className="mt-3 text-sm text-charcoal/60">
            Order <span className="font-medium text-charcoal">{order.order_number}</span> has been received. Our team
            will confirm it shortly and begin customization.
          </p>
        ) : (
          <p className="mt-3 text-sm text-charcoal/60">
            Your order has been received. You can view it under My Orders once processed.
          </p>
        )}
      </div>

      {paymentPending && (
        <div className="mt-8 border border-bronze/40 bg-bronze/5 p-5 text-sm leading-relaxed text-charcoal/70">
          Online payment is not yet active on the store — your order is saved with a pending payment. You can complete
          payment via our payment link on WhatsApp, or place a Cash on Delivery order instead.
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
