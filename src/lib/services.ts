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

/** Uploads a customer design image and returns (storagePath, publicUrl). */
export async function uploadDesignImage(file: File): Promise<{ path: string; url: string }> {
  const validationError = validateUpload(file);
  if (validationError) throw new Error(validationError);
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${crypto.randomUUID()}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('design-uploads').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('design-uploads').getPublicUrl(path);
  return { path, url: data.publicUrl };
}

export async function fetchProducts(options?: {
  categorySlug?: string;
  search?: string;
  sort?: string;
  maxPrice?: number;
  inStockOnly?: boolean;
}): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select('*, product_images(*), product_variants(*), categories(id, slug, name)')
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
  let products = (data || []) as Product[];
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
