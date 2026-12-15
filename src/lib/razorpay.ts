import { supabase } from '@/lib/supabase';

type RazorpaySuccessResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayFailureEvent = {
  error?: {
    description?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
};

type RazorpayInstance = {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureEvent) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptPromise = null;
          resolve(false);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      scriptPromise = null;
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
}

export type RazorpayApiResponse = {
  error?: string;
  razorpayOrderId?: string;
  razorpayKeyId?: string;
  amount?: number;
  currency?: string;
  verified?: boolean;
  alreadyPaid?: boolean;
  cancelled?: boolean;
  refunded?: boolean;
  alreadyRefunded?: boolean;
  refundId?: string | null;
};

export async function invokeRazorpay(
  action: 'create' | 'verify' | 'fail' | 'cancel' | 'refund',
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: RazorpayApiResponse }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Please sign in to continue.');
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

  const res = await fetch(`${supabaseUrl}/functions/v1/razorpay/${action}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabaseAnonKey,
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as RazorpayApiResponse;
  return { ok: res.ok, status: res.status, data };
}

export async function openRazorpayCheckout(params: {
  orderNumber: string;
  prefill?: { name?: string; email?: string; contact?: string };
  onVerifyingChange?: (verifying: boolean) => void;
  onVerified: () => void | Promise<void>;
  onGatewayUnavailable: () => void | Promise<void>;
  onFailed: (message: string) => void;
  onCancelled: () => void;
}): Promise<void> {
  const {
    orderNumber,
    prefill,
    onVerifyingChange,
    onVerified,
    onGatewayUnavailable,
    onFailed,
    onCancelled,
  } = params;

  const createRes = await invokeRazorpay('create', { orderNumber });
  if (createRes.status === 503) {
    await onGatewayUnavailable();
    return;
  }
  if (!createRes.ok) {
    throw new Error(createRes.data?.error || 'Could not initialize Razorpay checkout.');
  }

  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load Razorpay Checkout. Please check your connection and try again.');
  }

  let settled = false;
  let verifying = false;
  let failed = false;

  const rzp = new window.Razorpay({
    key: createRes.data.razorpayKeyId,
    amount: createRes.data.amount,
    currency: createRes.data.currency || 'INR',
    name: 'Abhishree Enterprises',
    description: `Order ${orderNumber}`,
    order_id: createRes.data.razorpayOrderId,
    prefill: {
      name: prefill?.name || '',
      email: prefill?.email || '',
      contact: prefill?.contact || '',
    },
    theme: { color: '#A67C52' },
    handler: async (response: RazorpaySuccessResponse) => {
      settled = true;
      verifying = true;
      onVerifyingChange?.(true);
      try {
        const verifyRes = await invokeRazorpay('verify', {
          orderNumber,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
        if (!verifyRes.ok || !verifyRes.data?.verified) {
          onFailed(verifyRes.data?.error || 'Payment verification failed. Please retry or contact support.');
          return;
        }
        await onVerified();
      } catch (err: unknown) {
        onFailed(
          err instanceof Error ? err.message : 'Could not verify payment. Please retry or check My Orders.'
        );
      } finally {
        verifying = false;
        onVerifyingChange?.(false);
      }
    },
    modal: {
      ondismiss: () => {
        if (!settled && !verifying && !failed) {
          onCancelled();
        }
      },
    },
  });

  rzp.on('payment.failed', async (resp: RazorpayFailureEvent) => {
    failed = true;
    const reason =
      resp?.error?.description || resp?.error?.reason || 'Payment could not be completed.';
    await invokeRazorpay('fail', {
      orderNumber,
      razorpay_order_id: resp?.error?.metadata?.order_id || createRes.data.razorpayOrderId,
      razorpay_payment_id: resp?.error?.metadata?.payment_id || null,
      reason,
    }).catch(() => null);
    if (!settled) {
      onFailed(`${reason} You can retry payment or cancel this order.`);
    }
  });

  rzp.open();
}
