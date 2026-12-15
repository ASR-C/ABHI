export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-');
}

export function isValidIndianMobile(phone: string): boolean {
  return /^[6-9]\d{9}$/.test(phone.replace(/\s|-/g, ''));
}

export function isValidPincode(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// 6-digit PINs map to 8 postal zones; all standard pincodes are serviceable
// for 5-7 day delivery. Free shipping above Rs 999, otherwise Rs 79.
export function shippingFeeFor(subtotal: number, pincode: string): number {
  if (!isValidPincode(pincode)) return 79;
  return subtotal >= 999 ? 0 : 79;
}

export function gstOn(subtotal: number): number {
  return Math.round(subtotal * 0.05);
}

export function discountFor(
  coupon: { discount_type: 'percent' | 'fixed'; discount_value: number },
  subtotal: number
): number {
  const d =
    coupon.discount_type === 'percent'
      ? Math.round((subtotal * coupon.discount_value) / 100)
      : coupon.discount_value;
  return Math.min(d, subtotal);
}

export function generateOrderNumber(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-6);
  const rand = Math.random().toString(36).toUpperCase().slice(2, 5);
  return `AE-${ts}${rand}`;
}

const RECENT_KEY = 'ae-recently-viewed';

export function getRecentlyViewed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function pushRecentlyViewed(slug: string) {
  try {
    const current = getRecentlyViewed().filter((s) => s !== slug);
    current.unshift(slug);
    localStorage.setItem(RECENT_KEY, JSON.stringify(current.slice(0, 8)));
  } catch {
    // storage unavailable
  }
}
