// Razorpay payment integration for Abhishree Enterprises.
// Creates payment orders server-side and verifies payment signatures.
// Configure secrets RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET before use.

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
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

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const supabaseAnon = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!
    );
    // Validate the caller's JWT and identify them
    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
    if (userError || !userData?.user) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const user = userData.user;

    const keyId = Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret) {
      return json({ error: 'Payment gateway is not configured yet. Use Cash on Delivery or contact support.' }, 503);
    }

    const { orderNumber } = await req.json();
    if (!orderNumber || typeof orderNumber !== 'string') {
      return json({ error: 'orderNumber is required' }, 400);
    }

    // service client for privileged order reads/writes
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Order must belong to the caller
    const { data: order, error: orderError } = await supabaseAdmin
      .from('orders')
      .select('id, order_number, user_id, total, payment_status, payment_reference')
      .eq('order_number', orderNumber)
      .maybeSingle();
    if (orderError || !order) return json({ error: 'Order not found' }, 404);
    if (order.user_id !== user.id) return json({ error: 'Forbidden' }, 403);
    if (order.payment_status === 'paid') return json({ error: 'Order already paid' }, 409);

    if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/create')) {
      // Create a Razorpay order server-side
      const auth = btoa(`${keyId}:${keySecret}`);
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(Number(order.total) * 100), // paise
          currency: 'INR',
          receipt: order.order_number,
        }),
      });
      if (!res.ok) {
        const detail = await res.text();
        console.error('Razorpay order creation failed', detail);
        return json({ error: 'Gateway error while creating payment order' }, 502);
      }
      const rzpOrder = await res.json();

      await supabaseAdmin.from('payments').insert({
        order_id: order.id,
        gateway: 'razorpay',
        gateway_order_id: rzpOrder.id,
        amount: Number(order.total),
        currency: 'INR',
        status: 'created',
      });
      await supabaseAdmin
        .from('orders')
        .update({ payment_reference: rzpOrder.id })
        .eq('id', order.id);

      return json({ razorpayOrderId: rzpOrder.id, razorpayKeyId: keyId, amount: rzpOrder.amount, currency: 'INR' });
    }

    // Verify signature: { orderNumber, razorpay_order_id, razorpay_payment_id, razorpay_signature }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return json({ error: 'Missing payment verification fields' }, 400);
    }

    const expected = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(keySecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signatureBuf = await crypto.subtle.sign(
      'HMAC',
      expected,
      new TextEncoder().encode(`${razorpay_order_id}|${razorpay_payment_id}`)
    );
    const expectedSig = Array.from(new Uint8Array(signatureBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (expectedSig !== razorpay_signature) {
      await supabaseAdmin.from('payments').update({ status: 'failed', signature_verified: false })
        .eq('gateway_order_id', razorpay_order_id);
      return json({ error: 'Payment signature verification failed' }, 400);
    }

    await supabaseAdmin.from('payments').update({
      status: 'paid',
      signature_verified: true,
      gateway_payment_id: razorpay_payment_id,
    }).eq('gateway_order_id', razorpay_order_id);

    await supabaseAdmin.from('orders').update({ payment_status: 'paid' }).eq('id', order.id);

    return json({ verified: true });
  } catch (err) {
    console.error(err);
    return json({ error: 'Internal server error' }, 500);
  }
});
