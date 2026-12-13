import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import type { Product } from '@/types';

type WishlistContextType = {
  productIds: Set<string>;
  toggleWishlist: (productId: string) => Promise<void>;
  isInWishlist: (productId: string) => boolean;
};

const WishlistContext = createContext<WishlistContextType | null>(null);

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [productIds, setProductIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) {
      setProductIds(new Set());
      return;
    }
    (async () => {
      const { data } = await supabase.from('wishlist_items').select('product_id').eq('user_id', user.id);
      if (data) setProductIds(new Set(data.map((d: any) => d.product_id)));
    })();
  }, [user]);

  async function toggleWishlist(productId: string) {
    if (!user) throw new Error('Please sign in to use your wishlist.');
    if (productIds.has(productId)) {
      const { error } = await supabase
        .from('wishlist_items')
        .delete()
        .eq('user_id', user.id)
        .eq('product_id', productId);
      if (error) throw error;
      setProductIds((prev) => {
        const next = new Set(prev);
        next.delete(productId);
        return next;
      });
    } else {
      const { error } = await supabase.from('wishlist_items').insert({
        user_id: user.id,
        product_id: productId,
      });
      if (error) throw error;
      setProductIds((prev) => new Set(prev).add(productId));
    }
  }

  return (
    <WishlistContext.Provider value={{ productIds, toggleWishlist, isInWishlist: (id) => productIds.has(id) }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider');
  return ctx;
}

export async function fetchWishlistProducts(userId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from('wishlist_items')
    .select('products:product_id (*, product_images (*))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data.map((d: any) => d.products).filter(Boolean);
}
