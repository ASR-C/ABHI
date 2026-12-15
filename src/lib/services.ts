import { supabase } from '@/lib/supabase';
import type { Product } from '@/types';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function validateUpload(file: File): string | null {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
    return 'Please upload a JPG, PNG, WEBP or GIF image.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Image must be smaller than 10 MB.';
  }
  return null;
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

/** Uploads a customer design image into their private user folder and returns (storagePath, signedUrl). */
export async function uploadDesignImage(file: File): Promise<{ path: string; url: string }> {
  const validationError = validateUpload(file);
  if (validationError) throw new Error(validationError);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Please sign in to upload your custom design.');
  }
  const rawExt = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${user.id}/${crypto.randomUUID()}-${Date.now()}.${rawExt}`;
  const { error } = await supabase.storage.from('design-uploads').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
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
  if (options?.maxPrice) query = query.lte('base_price', options.maxPrice);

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

  const { data, error } = await query;
  if (error) throw error;
  let products = (data || []) as unknown as Product[];
  if (options?.inStockOnly) products = products.filter((p) => p.stock > 0);
  return products;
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
  const { data, error } = await supabase.from('categories').select('*').order('sort_order');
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

export async function fetchFaqs() {
  const { data, error } = await supabase.from('faqs').select('*').order('sort_order');
  if (error) throw error;
  return data || [];
}
