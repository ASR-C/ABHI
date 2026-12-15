import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import { resolveDesignImageUrls } from './services';
import type { CartItem, CustomizationData, Product, ProductVariant } from '@/types';

type CartContextType = {
  items: CartItem[];
  loading: boolean;
  addToCart: (
    product: Product,
    variant: ProductVariant | null,
    quantity: number,
    customization: CustomizationData | null,
    unitPrice: number
  ) => Promise<void>;
  removeFromCart: (itemId: string) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  cartCount: number;
  subtotal: number;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCart = useCallback(async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('cart_items')
      .select(
        `id, product_id, variant_id, quantity, unit_price, customization,
         products:product_id (*, product_images (*), categories (id, slug, name)),
         product_variants:variant_id (id, product_id, name, option_type, price_delta, stock, sort_order)`
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });
    if (error) {
      console.error('Cart load failed', error);
    } else if (data) {
      const rows = data as unknown as Array<{
        id: string;
        product_id: string;
        variant_id: string | null;
        quantity: number;
        unit_price: number;
        customization: CustomizationData | null;
        products: Product | null;
        product_variants: ProductVariant | null;
      }>;
      const hydrated = await Promise.all(
        rows.map(async (row) => {
          let customization = row.customization;
          if (customization?.imagePaths?.length) {
            const signedUrls = await resolveDesignImageUrls(customization.imagePaths);
            if (signedUrls.length > 0) {
              customization = { ...customization, imageUrls: signedUrls };
            }
          }
          return {
            id: row.id,
            product_id: row.product_id,
            variant_id: row.variant_id,
            quantity: row.quantity,
            unit_price: row.unit_price,
            customization,
            product: row.products ?? undefined,
            variant: row.product_variants,
          };
        })
      );
      setItems(hydrated);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    loadCart();
    const channel = supabase
      .channel(`cart-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cart_items', filter: `user_id=eq.${user.id}` },
        () => loadCart()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadCart]);

  async function addToCart(
    product: Product,
    variant: ProductVariant | null,
    quantity: number,
    customization: CustomizationData | null,
    unitPrice: number
  ) {
    if (!user) throw new Error('Please sign in to add items to your cart.');
    const availableStock = variant ? variant.stock : product.stock;
    if (!customization) {
      const existing = items.find(
        (i) =>
          i.product_id === product.id &&
          (i.variant_id ?? null) === (variant?.id ?? null) &&
          !i.customization
      );
      if (existing) {
        const nextQty = existing.quantity + quantity;
        if (nextQty > availableStock) {
          throw new Error('Requested quantity exceeds available stock.');
        }
        const { error } = await supabase
          .from('cart_items')
          .update({ quantity: nextQty })
          .eq('id', existing.id);
        if (error) throw error;
        await loadCart();
        return;
      }
    }
    if (quantity > availableStock) {
      throw new Error('Requested quantity exceeds available stock.');
    }
    const { error } = await supabase.from('cart_items').insert({
      user_id: user.id,
      product_id: product.id,
      variant_id: variant?.id ?? null,
      quantity,
      unit_price: unitPrice,
      customization,
    });
    if (error) throw error;
    await loadCart();
  }

  async function removeFromCart(itemId: string) {
    const { error } = await supabase.from('cart_items').delete().eq('id', itemId);
    if (error) throw error;
    await loadCart();
  }

  async function updateQuantity(itemId: string, quantity: number) {
    if (quantity < 1) return;
    const { error } = await supabase.from('cart_items').update({ quantity }).eq('id', itemId);
    if (error) throw error;
    await loadCart();
  }

  async function clearCart() {
    if (!user) return;
    await supabase.from('cart_items').delete().eq('user_id', user.id);
    setItems([]);
  }

  const cartCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{ items, loading, addToCart, removeFromCart, updateQuantity, clearCart, cartCount, subtotal }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
