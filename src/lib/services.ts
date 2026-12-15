import { supabase } from '@/lib/supabase';
import { formatINR } from '@/lib/utils';
import type { Coupon, Product, Review } from '@/types';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DESIGN_IMAGES = 5;
export const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export function validateUpload(file: File): string | null {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
    return 'Please upload a JPG, PNG, WEBP or GIF image.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Image must be smaller than 10 MB.';
  }
  return null;
}

async function hasValidImageMagicBytes(file: File): Promise<boolean> {
  const buffer = await file.slice(0, 12).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return false;

  if (file.type === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (file.type === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (file.type === 'image/gif') {
    const header = String.fromCharCode(...bytes.slice(0, 6));
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (file.type === 'image/webp') {
    if (bytes.length < 12) return false;
    const riff = String.fromCharCode(...bytes.slice(0, 4));
    const webp = String.fromCharCode(...bytes.slice(8, 12));
    return riff === 'RIFF' && webp === 'WEBP';
  }
  return false;
}

const DESIGN_URL_TTL_SECONDS = 60 * 60 * 24;

/** Creates a short-lived signed URL for a private design-uploads object path. */
export async function getDesignSignedUrl(path: string): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from('design-uploads')
    .createSignedUrl(path, DESIGN_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/** Resolves signed URLs for an array of private design-uploads storage paths. */
export async function resolveDesignImageUrls(paths?: string[] | null): Promise<string[]> {
  if (!paths || paths.length === 0) return [];
  const urls = await Promise.all(paths.map((p) => getDesignSignedUrl(p)));
  return urls.filter((u): u is string => Boolean(u));
}

/** Deletes unused customer design uploads from private storage. */
export async function deleteDesignImages(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from('design-uploads').remove(paths);
  if (error) {
    console.error('Failed to remove design upload', error);
    return;
  }
  const { error: metaErr } = await supabase
    .from('design_files')
    .update({ deleted_at: new Date().toISOString() })
    .in('object_path', paths);
  if (metaErr) {
    console.error('Failed to mark design file deleted', metaErr);
  }
}

/** Uploads a customer design image into their private user folder and returns (storagePath, signedUrl). */
export async function uploadDesignImage(file: File): Promise<{ path: string; url: string }> {
  const validationError = validateUpload(file);
  if (validationError) throw new Error(validationError);
  const validMagic = await hasValidImageMagicBytes(file);
  if (!validMagic) {
    throw new Error('File content does not match a valid JPG, PNG, WEBP or GIF image.');
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Please sign in to upload your custom design.');
  }
  const ext = MIME_TO_EXT[file.type] ?? 'jpg';
  const path = `${user.id}/${crypto.randomUUID()}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('design-uploads').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;

  const { error: fileMetaErr } = await supabase.from('design_files').insert({
    user_id: user.id,
    object_path: path,
    mime_type: file.type,
    byte_size: file.size,
  });
  if (fileMetaErr) {
    console.error('Failed to record design file metadata', fileMetaErr);
  }

  const url = await getDesignSignedUrl(path);
  if (!url) throw new Error('Could not generate preview URL for uploaded image.');
  return { path, url };
}

export async function fetchProducts(options?: {
  categorySlug?: string;
  search?: string;
  sort?: string;
  maxPrice?: number;
  inStockOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<Product[]> {
  const categorySelect = options?.categorySlug
    ? 'categories!inner(id, slug, name)'
    : 'categories(id, slug, name)';
  let query = supabase
    .from('products')
    .select(`*, product_images(*), product_variants(*), ${categorySelect}`)
    .eq('active', true);

  if (options?.categorySlug) query = query.eq('categories.slug', options.categorySlug);
  if (options?.search) query = query.ilike('name', `%${options.search}%`);
  if (options?.maxPrice && options.maxPrice > 0) query = query.lte('base_price', options.maxPrice);
  if (options?.inStockOnly) query = query.gt('stock', 0);

  switch (options?.sort) {
    case 'price-asc':
      query = query.order('base_price', { ascending: true });
      break;
    case 'price-desc':
      query = query.order('base_price', { ascending: false });
      break;
    case 'newest':
      query = query.order('created_at', { ascending: false });
      break;
    default:
      query = query.order('featured', { ascending: false }).order('created_at', { ascending: false });
  }

  if (options?.limit && options.limit > 0) {
    if (options.offset && options.offset > 0) {
      query = query.range(options.offset, options.offset + options.limit - 1);
    } else {
      query = query.limit(options.limit);
    }
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as unknown as Product[];
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from('products')
    .select('*, product_images(*), product_variants(*), categories(id, slug, name)')
    .eq('slug', slug)
    .eq('active', true)
    .maybeSingle();
  if (error) throw error;
  return data as Product | null;
}

export async function fetchCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('active', true)
    .order('sort_order');
  if (error) throw error;
  return data || [];
}

export async function fetchApprovedTestimonials() {
  const { data, error } = await supabase
    .from('testimonials')
    .select('*')
    .eq('approved', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchCoupons() {
  const { data, error } = await supabase.from('coupons').select('*').eq('active', true);
  if (error) throw error;
  return data || [];
}

export async function hasActiveNonCancelledOrders(userId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .neq('status', 'Cancelled');
  if (error) return false;
  return (count ?? 0) > 0;
}

export function validateCouponForSubtotal(
  coupon: Coupon | undefined,
  subtotal: number,
  hasPriorOrder: boolean
): string | null {
  if (!coupon || !coupon.active) {
    return 'That coupon code is not valid.';
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= Date.now()) {
    return 'This coupon has expired.';
  }
  if (coupon.max_uses != null && (coupon.used_count ?? 0) >= coupon.max_uses) {
    return 'This coupon has reached its usage limit.';
  }
  if (coupon.first_order_only && hasPriorOrder) {
    return 'This coupon is valid on your first order only.';
  }
  if (subtotal < coupon.min_order_value) {
    return `Minimum order of ${formatINR(coupon.min_order_value)} required for this code.`;
  }
  return null;
}

export async function fetchProductReviews(productId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Review[];
}

export async function fetchFaqs() {
  const { data, error } = await supabase.from('faqs').select('*').order('sort_order');
  if (error) throw error;
  return data || [];
}

export async function fetchWishlistProducts(userId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from('wishlist_items')
    .select('products:product_id (*, product_images (*))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  const rows = data as unknown as Array<{ products: Product | null }>;
  return rows.map((d) => d.products).filter((p): p is Product => Boolean(p));
}
