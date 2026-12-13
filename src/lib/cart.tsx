import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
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
  }, [user]);

  async function loadCart() {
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
      setItems(
        data.map((row: any) => ({
          id: row.id,
          product_id: row.product_id,
          variant_id: row.variant_id,
          quantity: row.quantity,
          unit_price: row.unit_price,
          customization: row.customization,
          product: row.products,
          variant: row.product_variants,
        }))
      );
    }
    setLoading(false);
  }

  async function addToCart(
    product: Product,
    variant: ProductVariant | null,
    quantity: number,
    customization: CustomizationData | null,
    unitPrice: number
  ) {
    if (!user) throw new Error('Please sign in to add items to your cart.');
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
