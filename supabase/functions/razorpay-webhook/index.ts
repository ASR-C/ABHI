// Razorpay webhook receiver for Abhishree Enterprises.
// Verifies X-Razorpay-Signature with RAZORPAY_WEBHOOK_SECRET, re-checks payment
// state via Razorpay API, and processes payment.captured / order.paid / payment.failed idempotently.

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import {
  hmacSha256Hex,
  timingSafeEqualHex,
  verifyAndConfirmPayment,
  type OrderRecord,
} from '../_shared/razorpay.ts';

type WebhookPayload = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string } };
    order?: { entity?: { id?: string; receipt?: string } };
  };
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
    const keyId = Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!webhookSecret || !keyId || !keySecret) {
      return json({ error: 'Webhook is not configured' }, 503);
    }

    const signature = req.headers.get('X-Razorpay-Signature') ?? req.headers.get('x-razorpay-signature') ?? '';
    if (!signature) {
      return json({ error: 'Missing webhook signature' }, 401);
    }

    const rawBody = await req.text();
    const expectedSig = await hmacSha256Hex(webhookSecret, rawBody);
    if (!timingSafeEqualHex(expectedSig, signature)) {
      return json({ error: 'Invalid webhook signature' }, 401);
    }

    let payload: WebhookPayload;
    try {
      payload = JSON.parse(rawBody) as WebhookPayload;
    } catch {
      return json({ error: 'Invalid JSON payload' }, 400);
    }

    const eventName = typeof payload?.event === 'string' ? payload.event : '';
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderEntity = payload?.payload?.order?.entity;

    const razorpayOrderId: string | undefined = paymentEntity?.order_id ?? orderEntity?.id;
    const razorpayPaymentId: string | undefined = paymentEntity?.id;

    if (!razorpayOrderId) {
      return json({ ok: true, ignored: 'No Razorpay order ID in payload' });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Find database order by payment_reference, or fallback to payments.gateway_order_id
    const orderFetch = await supabaseAdmin
      .from('orders')
      .select(
        'id, order_number, user_id, total, status, payment_method, payment_status, payment_reference, reservation_expires_at, stock_released_at'
      )
      .eq('payment_reference', razorpayOrderId)
      .maybeSingle<OrderRecord>();

    if (orderFetch.error) {
      console.error('Webhook order lookup failed', orderFetch.error);
      return json({ error: 'Order lookup failed' }, 500);
    }
    let order = orderFetch.data;

    if (!order) {
      const { data: paymentRow, error: payLookupErr } = await supabaseAdmin
        .from('payments')
        .select('order_id')
        .eq('gateway_order_id', razorpayOrderId)
        .maybeSingle();
      if (payLookupErr) {
        console.error('Webhook payment lookup failed', payLookupErr);
        return json({ error: 'Payment lookup failed' }, 500);
      }
      if (paymentRow?.order_id) {
        const res = await supabaseAdmin
          .from('orders')
          .select(
            'id, order_number, user_id, total, status, payment_method, payment_status, payment_reference, reservation_expires_at, stock_released_at'
          )
          .eq('id', paymentRow.order_id)
          .maybeSingle<OrderRecord>();
        if (res.error) {
          console.error('Webhook fallback order lookup failed', res.error);
          return json({ error: 'Order lookup failed' }, 500);
        }
        order = res.data;
      }
    }

    if (!order) {
      return json({ ok: true, ignored: 'Matching order not found' });
    }

    if (order.payment_method !== 'razorpay') {
      return json({ ok: true, ignored: 'Non-Razorpay order' });
    }

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      if (!razorpayPaymentId) {
        return json({ ok: true, ignored: 'Missing payment ID for captured event' });
      }

      if (order.payment_status === 'paid') {
        const { data: paidRow, error: paidCheckErr } = await supabaseAdmin
          .from('payments')
          .select('id')
          .eq('order_id', order.id)
          .eq('gateway_payment_id', razorpayPaymentId)
          .eq('status', 'paid')
          .maybeSingle();
        if (paidCheckErr) {
          console.error('Webhook idempotency lookup failed', paidCheckErr);
          return json({ error: 'Payment lookup failed' }, 500);
        }
        if (paidRow) {
          return json({ ok: true, verified: true, alreadyPaid: true });
        }
      }

      const confirmResult = await verifyAndConfirmPayment({
        supabaseAdmin,
        order,
        razorpayOrderId,
        razorpayPaymentId,
        keyId,
        keySecret,
      });

      if (!confirmResult.ok) {
        return json({ error: confirmResult.error ?? 'Webhook confirmation failed' }, confirmResult.status);
      }

      return json({ ok: true, verified: true, alreadyPaid: Boolean(confirmResult.alreadyPaid) });
    }

    if (eventName === 'payment.failed') {
      // Never downgrade an already-paid order if events arrive out of order
      if (order.payment_status === 'paid') {
        return json({ ok: true, ignored: 'Order already paid' });
      }

      const { error: payFailErr } = await supabaseAdmin
        .from('payments')
        .update({ status: 'failed' })
        .eq('order_id', order.id)
        .eq('gateway_order_id', razorpayOrderId)
        .neq('status', 'paid');
      if (payFailErr) {
        console.error('Webhook failed to update payment status', payFailErr);
        return json({ error: 'Database update failed' }, 500);
      }

      const { error: orderFailErr } = await supabaseAdmin
        .from('orders')
        .update({ payment_status: 'failed' })
        .eq('id', order.id)
        .eq('status', 'Pending')
        .neq('payment_status', 'paid');
      if (orderFailErr) {
        console.error('Webhook failed to update order status', orderFailErr);
        return json({ error: 'Database update failed' }, 500);
      }

      return json({ ok: true, recorded: 'failed' });
    }

    return json({ ok: true, ignored: eventName });
  } catch (err) {
    console.error('Razorpay webhook error', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
