import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';

export type OrderRecord = {
  id: string;
  order_number: string;
  user_id: string | null;
  total: number | string;
  status: string;
  payment_method: string;
  payment_status: string;
  payment_reference: string | null;
  reservation_expires_at: string | null;
  stock_released_at: string | null;
};

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bytesA = new TextEncoder().encode(a);
  const bytesB = new TextEncoder().encode(b);
  if (bytesA.length === 0 || bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  return timingSafeEqual(a.trim().toLowerCase(), b.trim().toLowerCase());
}

export async function fetchRazorpayPayment(
  paymentId: string,
  keyId: string,
  keySecret: string
): Promise<{
  ok: boolean;
  statusCode: number;
  payment?: {
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
    captured?: boolean;
  };
  detail?: string;
}> {
  const auth = btoa(`${keyId}:${keySecret}`);
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    return { ok: false, statusCode: res.status, detail: await res.text() };
  }
  const payment = await res.json();
  return { ok: true, statusCode: res.status, payment };
}

export async function verifyAndConfirmPayment(params: {
  supabaseAdmin: SupabaseClient;
  order: OrderRecord;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  keyId: string;
  keySecret: string;
}): Promise<{ ok: boolean; status: number; alreadyPaid?: boolean; error?: string }> {
  const { supabaseAdmin, order, razorpayOrderId, razorpayPaymentId, keyId, keySecret } = params;

  const rzpLookup = await fetchRazorpayPayment(razorpayPaymentId, keyId, keySecret);
  if (!rzpLookup.ok || !rzpLookup.payment) {
    console.error('Razorpay payment fetch failed', rzpLookup.statusCode, rzpLookup.detail);
    return { ok: false, status: 502, error: 'Could not verify payment with Razorpay' };
  }

  const rzpPayment = rzpLookup.payment;
  const expectedPaise = Math.round(Number(order.total) * 100);

  if (rzpPayment.id !== razorpayPaymentId) {
    return { ok: false, status: 400, error: 'Payment ID mismatch' };
  }
  if (rzpPayment.order_id !== razorpayOrderId) {
    return { ok: false, status: 400, error: 'Payment does not match the Razorpay order' };
  }
  if (String(rzpPayment.currency).toUpperCase() !== 'INR') {
    return { ok: false, status: 400, error: 'Payment currency must be INR' };
  }
  if (Number(rzpPayment.amount) !== expectedPaise) {
    return { ok: false, status: 400, error: 'Payment amount mismatch' };
  }
  if (rzpPayment.status !== 'captured') {
    return { ok: false, status: 400, error: `Payment is not captured (status: ${rzpPayment.status})` };
  }

  const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc('confirm_razorpay_payment', {
    p_order_id: order.id,
    p_gateway_order_id: razorpayOrderId,
    p_gateway_payment_id: razorpayPaymentId,
    p_amount: Number(rzpPayment.amount) / 100,
    p_currency: rzpPayment.currency,
  });

  if (rpcError) {
    console.error('confirm_razorpay_payment RPC failed', rpcError);
    return { ok: false, status: 500, error: rpcError.message || 'Failed to confirm payment' };
  }

  const row = (Array.isArray(rpcData) ? rpcData[0] : rpcData) as
    | { verified: boolean; already_paid: boolean; message: string }
    | undefined;

  if (!row) {
    return { ok: false, status: 500, error: 'Payment confirmation returned no result' };
  }

  if (!row.verified) {
    return { ok: false, status: row.already_paid ? 409 : 400, error: row.message };
  }

  return { ok: true, status: 200, alreadyPaid: Boolean(row.already_paid) };
}
