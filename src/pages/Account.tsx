import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { LogOut, Package, Heart, MapPin, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { fetchWishlistProducts } from '@/lib/wishlist';
import { ProductCard } from '@/components/ProductCard';
import { formatINR, isValidIndianMobile } from '@/lib/utils';
import type { Address, Order, Profile, Product } from '@/types';

export function Account() {
  const { user, signOut, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [wishlist, setWishlist] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const [p, o, a, w] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
          supabase.from('orders').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
          supabase.from('addresses').select('*').eq('user_id', user.id),
          fetchWishlistProducts(user.id),
        ]);
        if (p.error || o.error || a.error) {
          setLoadError('Some account details could not be loaded. Please refresh.');
        }
        if (p.data) setProfile(p.data);
        if (o.data) setOrders(o.data);
        if (a.data) setAddresses(a.data);
        setWishlist(w);
      } catch (err) {
        console.error(err);
        setLoadError('Could not load account details.');
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  if (authLoading) {
    return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  }

  if (!user) return <Navigate to="/login?next=/account" replace />;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setProfileError(null);
    const trimmedPhone = profile.phone?.trim() || null;
    if (trimmedPhone && !isValidIndianMobile(trimmedPhone)) {
      setProfileError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    setSavingProfile(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: profile.full_name.trim(), phone: trimmedPhone })
      .eq('id', user!.id);
    setSavingProfile(false);
    if (error) {
      setProfileError(error.message);
      return;
    }
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
  }

  const openOrders = orders.filter((o) => !['Delivered', 'Cancelled', 'Refunded'].includes(o.status)).length;

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-3">My Account</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium">Hello, {profile?.full_name || user.email?.split('@')[0]}</h1>
        </div>
        <button onClick={() => signOut()} className="inline-flex items-center gap-2 text-[12px] uppercase tracking-widest2 text-charcoal/60 hover:text-charcoal transition-colors">
          <LogOut size={14} /> Sign Out
        </button>
      </div>

      {loading ? (
        <div className="h-64 animate-pulse bg-beige" />
      ) : (
        <div className="grid gap-10 lg:grid-cols-[280px_1fr]">
          {/* Side nav */}
          <aside className="space-y-2 h-fit">
            {[
              { href: '#profile', icon: UserIcon, label: 'Profile' },
              { href: '#orders', icon: Package, label: `Orders (${orders.length})` },
              { href: '#wishlist', icon: Heart, label: `Wishlist (${wishlist.length})` },
              { href: '#addresses', icon: MapPin, label: `Addresses (${addresses.length})` },
            ].map(({ href, icon: Icon, label }) => (
              <a
                key={href}
                href={href}
                className="flex items-center gap-3 border border-charcoal/10 bg-white px-5 py-3.5 text-sm hover:border-bronze transition-colors"
              >
                <Icon size={16} className="text-bronze" strokeWidth={1.5} /> {label}
              </a>
            ))}
            {openOrders > 0 && (
              <p className="px-5 pt-3 text-xs text-charcoal/50">{openOrders} order{openOrders > 1 ? 's' : ''} in progress</p>
            )}
          </aside>

          <div className="space-y-14 min-w-0">
            {/* Profile */}
            <section id="profile">
              <h2 className="font-serif text-xl mb-5">Profile</h2>
              <form onSubmit={saveProfile} className="grid max-w-lg gap-5 sm:grid-cols-2">
                <div>
                  <label className="label-field">Full Name</label>
                  <input
                    value={profile?.full_name ?? ''}
                    onChange={(e) => setProfile((p) => (p ? { ...p, full_name: e.target.value } : p))}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-field">Phone</label>
                  <input
                    value={profile?.phone ?? ''}
                    onChange={(e) => setProfile((p) => (p ? { ...p, phone: e.target.value } : p))}
                    className="input-field"
                    inputMode="numeric"
                    maxLength={10}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-field">Email</label>
                  <input value={profile?.email ?? user.email ?? ''} disabled className="input-field opacity-60" />
                </div>
                <button type="submit" disabled={savingProfile} className="btn-outline w-fit">
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
                {savedMsg && <p className="self-center text-sm text-green-800">Profile saved.</p>}
                {profileError && <p className="sm:col-span-2 text-sm text-red-700">{profileError}</p>}
              </form>
              {loadError && <p className="mt-4 text-sm text-red-700">{loadError}</p>}
            </section>

            {/* Orders */}
            <section id="orders">
              <h2 className="font-serif text-xl mb-5">Order History</h2>
              {orders.length === 0 ? (
                <p className="text-sm text-charcoal/60">
                  No orders yet. <Link to="/shop" className="text-bronze">Start shopping</Link>.
                </p>
              ) : (
                <div className="space-y-3">
                  {orders.map((o) => (
                    <OrderRow
                      key={o.id}
                      order={o}
                      onCancelled={(orderId) =>
                        setOrders((prev) =>
                          prev.map((row) => (row.id === orderId ? { ...row, status: 'Cancelled' } : row))
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Wishlist */}
            <section id="wishlist">
              <h2 className="font-serif text-xl mb-5">Wishlist</h2>
              {wishlist.length === 0 ? (
                <p className="text-sm text-charcoal/60">
                  Nothing saved yet. Tap the heart on any product to add it.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
                  {wishlist.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </section>

            {/* Addresses */}
            <section id="addresses">
              <h2 className="font-serif text-xl mb-5">Saved Addresses</h2>
              {addresses.length === 0 ? (
                <p className="text-sm text-charcoal/60">Addresses you save at checkout appear here.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {addresses.map((a) => (
                    <div key={a.id} className="border border-charcoal/10 bg-white p-5 text-sm">
                      <p className="font-medium">{a.full_name}</p>
                      <p className="mt-1 text-charcoal/60">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</p>
                      <p className="text-charcoal/60">{a.city}, {a.state} {a.pincode}</p>
                      <p className="mt-1 text-charcoal/60">{a.phone}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function OrderRow({ order, onCancelled }: { order: Order; onCancelled: (orderId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [items, setItems] = useState<Order['order_items'] | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  useEffect(() => {
    if (!expanded || items !== null) return;
    let active = true;
    setLoadingItems(true);
    setRowError(null);
    (async () => {
      const { data, error } = await supabase.from('order_items').select('*').eq('order_id', order.id);
      if (!active) return;
      if (error) {
        setRowError('Could not load order items.');
      } else {
        setItems(data ?? []);
      }
      setLoadingItems(false);
    })();
    return () => {
      active = false;
    };
  }, [expanded, order.id, items]);

  const cancelled = ['Cancelled', 'Refunded'].includes(order.status);

  async function cancelOrder() {
    setCancelling(true);
    setRowError(null);
    const { error } = await supabase.from('orders').update({ status: 'Cancelled' }).eq('id', order.id);
    setCancelling(false);
    if (error) {
      setRowError(error.message);
      return;
    }
    onCancelled(order.id);
  }

  return (
    <div className="border border-charcoal/10 bg-white">
      <button
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left text-sm"
      >
        <div>
          <p className="font-medium">{order.order_number}</p>
          <p className="text-xs text-charcoal/50">{new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
        </div>
        <span className={`px-2.5 py-1 text-[10px] uppercase tracking-widest2 ${cancelled ? 'bg-red-50 text-red-700' : 'bg-bronze/10 text-bronze-dark'}`}>
          {order.status}
        </span>
        <span className="font-medium">{formatINR(order.total)}</span>
      </button>
      {expanded && (
        <div className="border-t border-charcoal/10 px-5 py-4 text-sm">
          {loadingItems ? (
            <p className="text-xs text-charcoal/50">Loading items...</p>
          ) : (
            (items ?? []).map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-4 py-1.5">
                <div>
                  <p>{item.product_name}{item.variant_name ? ` · ${item.variant_name}` : ''}</p>
                  <p className="text-xs text-charcoal/50">Qty {item.quantity}{item.customization ? ' · Customized' : ''}</p>
                </div>
                <p>{formatINR(item.unit_price * item.quantity)}</p>
              </div>
            ))
          )}
          <p className="mt-3 text-xs text-charcoal/50">
            Payment: {order.payment_method === 'cod' ? 'Cash on Delivery' : 'UPI / Card'} · {order.payment_status}
          </p>
          {order.tracking_number && (
            <p className="mt-1 text-xs text-charcoal/50">Tracking: {order.tracking_number}</p>
          )}
          {rowError && <p className="mt-2 text-xs text-red-700">{rowError}</p>}
          {order.status === 'Pending' && order.payment_status !== 'paid' && (
            <button onClick={cancelOrder} disabled={cancelling} className="mt-3 text-xs text-red-700 hover:underline disabled:opacity-50">
              {cancelling ? 'Cancelling...' : 'Cancel this order'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Orders() {
  const { user, loading: authLoading } = useAuth();
  if (authLoading) return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  if (!user) return <Navigate to="/login?next=/orders" replace />;
  // Reuse the Account page's orders section through a lightweight wrapper
  return <Account />;
}

export function WishlistPage() {
  const { user, loading: authLoading } = useAuth();
  const [wishlist, setWishlist] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    fetchWishlistProducts(user.id).then((p) => {
      setWishlist(p);
      setLoading(false);
    });
  }, [user]);

  if (authLoading) return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;

  if (!user) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Your Wishlist</h1>
        <p className="mt-3 text-sm text-charcoal/60">Sign in to save products you love.</p>
        <Link to="/login?next=/wishlist" className="btn-primary mt-8">Sign In</Link>
      </div>
    );
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <p className="eyebrow mb-3">Saved for Later</p>
      <h1 className="font-serif text-3xl sm:text-4xl font-medium mb-10">Your Wishlist</h1>
      {loading ? (
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="aspect-[4/5] animate-pulse bg-beige" />)}
        </div>
      ) : wishlist.length === 0 ? (
        <p className="text-sm text-charcoal/60">
          Nothing here yet. <Link to="/shop" className="text-bronze">Browse the shop</Link> and tap the heart icon.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {wishlist.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </div>
  );
}
