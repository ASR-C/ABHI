// Razorpay payment integration for Abhishree Enterprises.
// Creates payment orders server-side, verifies signatures + capture status via Razorpay API,
// records failures/cancellations, and confirms payment idempotently via confirm_razorpay_payment().
// Configure secrets RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET before use.

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import {
  hmacSha256Hex,
  timingSafeEqualHex,
  verifyAndConfirmPayment,
  type OrderRecord,
} from '../_shared/razorpay.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);
    const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
    if (userError || !userData?.user) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const user = userData.user;

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Invalid JSON payload' }, 400);
    }

    const orderNumber = body?.orderNumber;
    if (!orderNumber || typeof orderNumber !== 'string') {
      return json({ error: 'orderNumber is required' }, 400);
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Opportunistically release expired unpaid Razorpay reservations
    const { error: expiryErr } = await supabaseAdmin.rpc('release_expired_razorpay_reservations');
    if (expiryErr) {
      console.error('Failed to sweep expired reservations', expiryErr);
    }

    // Order must belong to the authenticated caller
    const { data: order, error: orderError } = await supabaseAdmin
      .from('orders')
      .select(
        'id, order_number, user_id, total, status, payment_method, payment_status, payment_reference, reservation_expires_at, stock_released_at'
      )
      .eq('order_number', orderNumber)
      .maybeSingle<OrderRecord>();

    if (orderError) {
      console.error('Order lookup failed', orderError);
      return json({ error: 'Failed to load order' }, 500);
    }
    if (!order) return json({ error: 'Order not found' }, 404);
    const pathname = new URL(req.url).pathname.replace(/\/+$/, '');
    const isRefundRoute = pathname.endsWith('/refund');

    // Order must belong to caller unless an administrator initiates /refund
    if (isRefundRoute) {
      const { data: profile, error: profErr } = await supabaseAdmin
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();
      if (profErr || !profile?.is_admin) {
        return json({ error: 'Forbidden: admin access required' }, 403);
      }
    } else if (order.user_id !== user.id) {
      return json({ error: 'Forbidden' }, 403);
    }

    if (order.payment_method !== 'razorpay') {
      return json({ error: 'Order is not a Razorpay order' }, 400);
    }

    // -------- Cancel unpaid order explicitly --------
    if (pathname.endsWith('/cancel')) {
      if (order.payment_status === 'paid') {
        return json({ error: 'Cannot cancel a paid order' }, 409);
      }
      if (order.status === 'Cancelled') {
        return json({ cancelled: true, alreadyCancelled: true });
      }
      if (order.status !== 'Pending') {
        return json({ error: 'Order cannot be cancelled in its current state' }, 409);
      }

      const { error: payUpdateErr } = await supabaseAdmin
        .from('payments')
        .update({ status: 'failed' })
        .eq('order_id', order.id)
        .eq('status', 'created');
      if (payUpdateErr) {
        console.error('Failed to update payments on cancel', payUpdateErr);
        return json({ error: 'Failed to update payment state' }, 500);
      }

      const nextPaymentStatus = order.payment_status === 'pending' ? 'failed' : order.payment_status;
      const { error: orderCancelErr } = await supabaseAdmin
        .from('orders')
        .update({ status: 'Cancelled', payment_status: nextPaymentStatus })
        .eq('id', order.id)
        .eq('status', 'Pending')
        .neq('payment_status', 'paid');
      if (orderCancelErr) {
        console.error('Failed to cancel order', orderCancelErr);
        return json({ error: 'Failed to cancel order' }, 500);
      }

      return json({ cancelled: true });
    }

    // -------- Record failed payment attempt --------
    if (pathname.endsWith('/fail')) {
      if (order.payment_status === 'paid') {
        return json({ recorded: false, alreadyPaid: true });
      }

      const razorpayOrderId =
        typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : order.payment_reference;
      const failureReason =
        typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;

      if (razorpayOrderId && order.payment_reference === razorpayOrderId) {
        const { error: payFailErr } = await supabaseAdmin
          .from('payments')
          .update({ status: 'failed', failure_reason: failureReason })
          .eq('order_id', order.id)
          .eq('gateway_order_id', razorpayOrderId)
          .neq('status', 'paid');
        if (payFailErr) {
          console.error('Failed to update payment failure status', payFailErr);
          return json({ error: 'Failed to record payment failure' }, 500);
        }
      }

      const { error: orderFailErr } = await supabaseAdmin
        .from('orders')
        .update({ payment_status: 'failed' })
        .eq('id', order.id)
        .eq('status', 'Pending')
        .neq('payment_status', 'paid');
      if (orderFailErr) {
        console.error('Failed to update order payment_status', orderFailErr);
        return json({ error: 'Failed to record payment failure' }, 500);
      }

      return json({ recorded: true });
    }

    const keyId = Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret) {
      return json(
        { error: 'Payment gateway is not configured yet. Use Cash on Delivery or contact support.' },
        503
      );
    }

    // -------- Admin Razorpay refund --------
    if (isRefundRoute) {
      if (order.payment_status === 'refunded') {
        return json({ refunded: true, alreadyRefunded: true });
      }
      if (order.payment_status !== 'paid') {
        return json({ error: 'Only paid Razorpay orders can be refunded' }, 409);
      }

      const { data: paidPayment, error: paidLookupErr } = await supabaseAdmin
        .from('payments')
        .select('id, gateway_payment_id, amount')
        .eq('order_id', order.id)
        .eq('status', 'paid')
        .not('gateway_payment_id', 'is', null)
        .maybeSingle();
      if (paidLookupErr || !paidPayment?.gateway_payment_id) {
        console.error('Paid payment row missing for refund', paidLookupErr);
        return json({ error: 'Captured Razorpay payment record not found for order' }, 404);
      }

      const refundReason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 300)
          : 'Refund initiated by administrator';
      const refundPaise = Math.round(Number(order.total) * 100);
      const auth = btoa(`${keyId}:${keySecret}`);

      const refundRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paidPayment.gateway_payment_id)}/refund`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: refundPaise,
            notes: { order_number: order.order_number, reason: refundReason },
          }),
        }
      );

      if (!refundRes.ok) {
        const detail = await refundRes.text();
        console.error('Razorpay refund API error', detail);
        return json({ error: 'Razorpay refund request failed' }, 502);
      }

      const rzpRefund = await refundRes.json();
      const refundId = typeof rzpRefund?.id === 'string' ? rzpRefund.id : null;

      const { error: payRefundErr } = await supabaseAdmin
        .from('payments')
        .update({ status: 'refunded' })
        .eq('id', paidPayment.id);
      if (payRefundErr) {
        console.error('Failed to mark payment refunded', payRefundErr);
        return json({ error: 'Failed to update payment status' }, 500);
      }

      const { error: orderRefundErr } = await supabaseAdmin
        .from('orders')
        .update({ status: 'Refunded', payment_status: 'refunded' })
        .eq('id', order.id);
      if (orderRefundErr) {
        console.error('Failed to mark order refunded', orderRefundErr);
        return json({ error: 'Failed to update order status' }, 500);
      }

      const { error: refundLogErr } = await supabaseAdmin.from('cancellations_and_refunds').insert({
        order_id: order.id,
        record_type: 'refund',
        payment_id: paidPayment.id,
        gateway_refund_id: refundId,
        amount: Number(order.total),
        reason: refundReason,
        status: 'processed',
        initiated_by: user.id,
        processed_at: new Date().toISOString(),
      });
      if (refundLogErr && refundLogErr.code !== '23505') {
        console.error('Failed to record refund row', refundLogErr);
      }

      return json({ refunded: true, refundId });
    }

    // -------- Create (or reuse) Razorpay order --------
    if (pathname.endsWith('/create')) {
      if (order.payment_status === 'paid') {
        return json({ error: 'Order already paid' }, 409);
      }

      const expired =
        order.reservation_expires_at !== null &&
        new Date(order.reservation_expires_at).getTime() <= Date.now();
      if (order.status !== 'Pending' || order.stock_released_at !== null || expired) {
        return json(
          { error: 'Order reservation has expired or was cancelled. Please place a new order.' },
          409
        );
      }

      const amountPaise = Math.round(Number(order.total) * 100);
      if (amountPaise <= 0) {
        return json({ error: 'Order total must be greater than zero' }, 400);
      }

      // Idempotently reuse an existing open Razorpay order for retries
      if (order.payment_reference) {
        const { data: existingPay, error: existingPayErr } = await supabaseAdmin
          .from('payments')
          .select('gateway_order_id, amount, currency, status')
          .eq('order_id', order.id)
          .eq('gateway_order_id', order.payment_reference)
          .maybeSingle();
        if (existingPayErr) {
          console.error('Existing payment lookup failed', existingPayErr);
          return json({ error: 'Failed to check existing payment order' }, 500);
        }
        if (
          existingPay &&
          existingPay.status !== 'paid' &&
          Math.round(Number(existingPay.amount) * 100) === amountPaise &&
          existingPay.currency === 'INR'
        ) {
          return json({
            razorpayOrderId: existingPay.gateway_order_id,
            razorpayKeyId: keyId,
            amount: amountPaise,
            currency: 'INR',
            expiresAt: order.reservation_expires_at,
          });
        }
      }

      const auth = btoa(`${keyId}:${keySecret}`);
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: order.order_number,
          payment_capture: 1,
        }),
      });
      if (!res.ok) {
        const detail = await res.text();
        console.error('Razorpay order creation failed', detail);
        return json({ error: 'Gateway error while creating payment order' }, 502);
      }
      const rzpOrder = await res.json();
      if (
        !rzpOrder?.id ||
        Number(rzpOrder.amount) !== amountPaise ||
        String(rzpOrder.currency).toUpperCase() !== 'INR'
      ) {
        console.error('Unexpected Razorpay order payload', rzpOrder);
        return json({ error: 'Gateway returned invalid order metadata' }, 502);
      }

      const { error: insertPayErr } = await supabaseAdmin.from('payments').insert({
        order_id: order.id,
        gateway: 'razorpay',
        gateway_order_id: rzpOrder.id,
        amount: Number(order.total),
        currency: 'INR',
        status: 'created',
      });
      if (insertPayErr) {
        console.error('Failed to insert payment row', insertPayErr);
        return json({ error: 'Failed to record payment order' }, 500);
      }

      const { error: updateOrderErr } = await supabaseAdmin
        .from('orders')
        .update({ payment_reference: rzpOrder.id })
        .eq('id', order.id)
        .neq('payment_status', 'paid');
      if (updateOrderErr) {
        console.error('Failed to update order payment_reference', updateOrderErr);
        return json({ error: 'Failed to link payment order' }, 500);
      }

      return json({
        razorpayOrderId: rzpOrder.id,
        razorpayKeyId: keyId,
        amount: rzpOrder.amount,
        currency: 'INR',
        expiresAt: order.reservation_expires_at,
      });
    }

    // -------- Verify signature & capture status (/verify or root POST) --------
    const razorpay_order_id = body.razorpay_order_id;
    const razorpay_payment_id = body.razorpay_payment_id;
    const razorpay_signature = body.razorpay_signature;

    if (
      !razorpay_order_id ||
      typeof razorpay_order_id !== 'string' ||
      !razorpay_payment_id ||
      typeof razorpay_payment_id !== 'string' ||
      !razorpay_signature ||
      typeof razorpay_signature !== 'string'
    ) {
      return json({ error: 'Missing payment verification fields' }, 400);
    }

    // Idempotent handling if the exact same payment was already verified
    if (order.payment_status === 'paid') {
      const { data: paidRow, error: paidLookupErr } = await supabaseAdmin
        .from('payments')
        .select('id')
        .eq('order_id', order.id)
        .eq('gateway_payment_id', razorpay_payment_id)
        .eq('status', 'paid')
        .maybeSingle();
      if (paidLookupErr) {
        console.error('Idempotency lookup failed', paidLookupErr);
        return json({ error: 'Failed to verify existing payment state' }, 500);
      }
      if (paidRow) {
        return json({ verified: true, alreadyPaid: true });
      }
      return json({ error: 'Order already paid' }, 409);
    }

    if (order.payment_reference !== razorpay_order_id) {
      const { data: payRefRow, error: payRefErr } = await supabaseAdmin
        .from('payments')
        .select('id')
        .eq('order_id', order.id)
        .eq('gateway_order_id', razorpay_order_id)
        .maybeSingle();
      if (payRefErr) {
        console.error('Payment reference lookup failed', payRefErr);
        return json({ error: 'Failed to verify payment reference' }, 500);
      }
      if (!payRefRow) {
        return json({ error: 'Payment order reference mismatch' }, 400);
      }
    }

    const expectedSig = await hmacSha256Hex(keySecret, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (!timingSafeEqualHex(expectedSig, razorpay_signature)) {
      const { error: markFailedErr } = await supabaseAdmin
        .from('payments')
        .update({ status: 'failed', signature_verified: false })
        .eq('order_id', order.id)
        .eq('gateway_order_id', razorpay_order_id)
        .neq('status', 'paid');
      if (markFailedErr) {
        console.error('Failed to record failed signature attempt', markFailedErr);
      }
      return json({ error: 'Payment signature verification failed' }, 400);
    }

    const confirmResult = await verifyAndConfirmPayment({
      supabaseAdmin,
      order,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      keyId,
      keySecret,
    });

    if (!confirmResult.ok) {
      return json({ error: confirmResult.error ?? 'Payment verification failed' }, confirmResult.status);
    }

    return json({ verified: true, alreadyPaid: Boolean(confirmResult.alreadyPaid) });
  } catch (err) {
    console.error(err);
    return json({ error: 'Internal server error' }, 500);
  }
});
