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
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        error_description?: string;
        error_reason?: string;
      };
    };
    order?: { entity?: { id?: string; receipt?: string } };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
      };
    };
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
    const eventId =
      req.headers.get('X-Razorpay-Event-Id') ?? req.headers.get('x-razorpay-event-id') ?? null;
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderEntity = payload?.payload?.order?.entity;
    const refundEntity = payload?.payload?.refund?.entity;

    const razorpayOrderId: string | undefined = paymentEntity?.order_id ?? orderEntity?.id;
    const razorpayPaymentId: string | undefined = paymentEntity?.id ?? refundEntity?.payment_id;

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    let webhookLogId: string | null = null;
    const { data: webhookRow, error: webhookInsertErr } = await supabaseAdmin
      .from('payment_webhook_events')
      .insert({
        gateway: 'razorpay',
        event_id: eventId,
        event_name: eventName || 'unknown',
        gateway_order_id: razorpayOrderId ?? null,
        gateway_payment_id: razorpayPaymentId ?? null,
        payload,
        processing_status: 'received',
      })
      .select('id')
      .maybeSingle();

    if (webhookInsertErr) {
      if (webhookInsertErr.code === '23505' && eventId) {
        return json({ ok: true, deduplicated: true });
      }
      console.error('Failed to log webhook event', webhookInsertErr);
    } else if (webhookRow?.id) {
      webhookLogId = webhookRow.id;
    }

    const markWebhook = async (statusLabel: string) => {
      if (!webhookLogId) return;
      await supabaseAdmin
        .from('payment_webhook_events')
        .update({ processing_status: statusLabel })
        .eq('id', webhookLogId);
    };

    if (eventName === 'refund.processed' || eventName === 'refund.created') {
      const refundId = refundEntity?.id ?? null;
      const refundPayId = refundEntity?.payment_id ?? paymentEntity?.id;
      if (!refundPayId) {
        await markWebhook('ignored:missing_refund_payment_id');
        return json({ ok: true, ignored: 'Missing payment_id on refund webhook' });
      }

      const { data: payRow, error: payErr } = await supabaseAdmin
        .from('payments')
        .select('id, order_id, amount')
        .eq('gateway_payment_id', refundPayId)
        .maybeSingle();

      if (payErr || !payRow) {
        await markWebhook('ignored:refund_payment_not_found');
        return json({ ok: true, ignored: 'Matching payment not found for refund' });
      }

      if (eventName === 'refund.processed' || refundEntity?.status === 'processed') {
        await supabaseAdmin.from('payments').update({ status: 'refunded' }).eq('id', payRow.id);
        await supabaseAdmin
          .from('orders')
          .update({ status: 'Refunded', payment_status: 'refunded' })
          .eq('id', payRow.order_id);
      } else {
        await supabaseAdmin
          .from('orders')
          .update({ status: 'Refund Initiated' })
          .eq('id', payRow.order_id)
          .neq('status', 'Refunded');
      }

      const refundAmount = refundEntity?.amount ? Number(refundEntity.amount) / 100 : Number(payRow.amount);
      const { error: refInsErr } = await supabaseAdmin.from('cancellations_and_refunds').insert({
        order_id: payRow.order_id,
        record_type: 'refund',
        payment_id: payRow.id,
        gateway_refund_id: refundId,
        amount: refundAmount,
        reason: 'Razorpay refund webhook update',
        status: eventName === 'refund.processed' ? 'processed' : 'initiated',
        processed_at: eventName === 'refund.processed' ? new Date().toISOString() : null,
      });
      if (refInsErr && refInsErr.code !== '23505') {
        console.error('Failed to insert refund webhook record', refInsErr);
      }

      await markWebhook('recorded_refund');
      return json({ ok: true, refunded: true });
    }

    if (!razorpayOrderId) {
      await markWebhook('ignored:missing_order_id');
      return json({ ok: true, ignored: 'No Razorpay order ID in payload' });
    }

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
      await markWebhook('ignored:order_not_found');
      return json({ ok: true, ignored: 'Matching order not found' });
    }

    if (order.payment_method !== 'razorpay') {
      await markWebhook('ignored:non_razorpay');
      return json({ ok: true, ignored: 'Non-Razorpay order' });
    }

    if (eventName === 'payment.captured' || eventName === 'order.paid') {
      if (!razorpayPaymentId) {
        await markWebhook('ignored:missing_payment_id');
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
          await markWebhook('error:idempotency_lookup');
          return json({ error: 'Payment lookup failed' }, 500);
        }
        if (paidRow) {
          await markWebhook('already_paid');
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
        await markWebhook(`error:${confirmResult.error ?? 'verification_failed'}`);
        return json({ error: confirmResult.error ?? 'Webhook confirmation failed' }, confirmResult.status);
      }

      await markWebhook('confirmed');
      return json({ ok: true, verified: true, alreadyPaid: Boolean(confirmResult.alreadyPaid) });
    }

    if (eventName === 'payment.failed') {
      // Never downgrade an already-paid order if events arrive out of order
      if (order.payment_status === 'paid') {
        await markWebhook('ignored:already_paid');
        return json({ ok: true, ignored: 'Order already paid' });
      }

      const failureReason =
        paymentEntity?.error_description ?? paymentEntity?.error_reason ?? null;
      const { error: payFailErr } = await supabaseAdmin
        .from('payments')
        .update({ status: 'failed', failure_reason: failureReason })
        .eq('order_id', order.id)
        .eq('gateway_order_id', razorpayOrderId)
        .neq('status', 'paid');
      if (payFailErr) {
        console.error('Webhook failed to update payment status', payFailErr);
        await markWebhook('error:payment_fail_update');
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
        await markWebhook('error:order_fail_update');
        return json({ error: 'Database update failed' }, 500);
      }

      await markWebhook('recorded_failed');
      return json({ ok: true, recorded: 'failed' });
    }

    await markWebhook(`ignored:${eventName}`);
    return json({ ok: true, ignored: eventName });
  } catch (err) {
    console.error('Razorpay webhook error', err);
    return json({ error: 'Internal server error' }, 500);
  }
});
