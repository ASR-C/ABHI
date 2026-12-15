import { useEffect, useState } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { Loader2, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { resolveDesignImageUrls } from '@/lib/services';
import { formatINR, slugify } from '@/lib/utils';
import { ORDER_STATUSES } from '@/types';
import type { Coupon, Order, OrderItem, OrderStatus, Product, ProductVariant, Review, Testimonial, Category } from '@/types';

type Tab = 'overview' | 'products' | 'orders' | 'coupons' | 'moderation';

export function Admin() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');

  if (authLoading) return <div className="container-page py-16"><div className="h-64 animate-pulse bg-beige" /></div>;
  if (!user) return <Navigate to="/login?next=/admin" replace />;
  if (!isAdmin) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Access restricted</h1>
        <p className="mt-3 text-sm text-charcoal/60">
          This dashboard is available to store administrators only.
        </p>
        <Link to="/" className="btn-primary mt-8">Back to Store</Link>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'products', label: 'Products' },
    { id: 'orders', label: 'Orders' },
    { id: 'coupons', label: 'Coupons' },
    { id: 'moderation', label: 'Reviews & Testimonials' },
  ];

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow mb-3">Administration</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-medium">Store Dashboard</h1>
        </div>
        <span className="border border-bronze/40 bg-bronze/5 px-3 py-1.5 text-[10px] uppercase tracking-widest2 text-bronze-dark">
          Admin Access
        </span>
      </div>

      <div className="mb-10 flex gap-2 overflow-x-auto no-scrollbar border-b border-charcoal/10">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 border-b-2 px-4 pb-3 pt-1 text-[12px] uppercase tracking-widest2 transition-colors ${
              tab === t.id ? 'border-bronze text-bronze' : 'border-transparent text-charcoal/60 hover:text-charcoal'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <Overview />}
      {tab === 'products' && <Products />}
      {tab === 'orders' && <Orders />}
      {tab === 'coupons' && <Coupons />}
      {tab === 'moderation' && <Moderation />}
    </div>
  );
}

/* ---------- Overview ---------- */

function Overview() {
  const [stats, setStats] = useState({ orders: 0, pending: 0, delivered: 0, revenue: 0, pendingCod: 0, products: 0 });
  const [recent, setRecent] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [{ data: orders, error: ordersErr }, { count: productCount, error: prodErr }] = await Promise.all([
        supabase.from('orders').select('*').order('created_at', { ascending: false }),
        supabase.from('products').select('*', { count: 'exact', head: true }),
      ]);
      if (ordersErr || prodErr) {
        setError(ordersErr?.message ?? prodErr?.message ?? 'Could not load overview metrics.');
      }
      const list = (orders ?? []) as Order[];
      const activeOrders = list.filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded');
      const paidRevenue = activeOrders
        .filter((o) => o.payment_status === 'paid')
        .reduce((s, o) => s + Number(o.total), 0);
      const pendingCod = activeOrders
        .filter((o) => o.payment_method === 'cod' && o.payment_status === 'pending')
        .reduce((s, o) => s + Number(o.total), 0);
      setStats({
        orders: list.length,
        pending: list.filter((o) => ['Pending', 'Confirmed', 'Processing'].includes(o.status)).length,
        delivered: list.filter((o) => o.status === 'Delivered').length,
        revenue: paidRevenue,
        pendingCod,
        products: productCount ?? 0,
      });
      setRecent(list.slice(0, 6));
      setLoading(false);
    })();
  }, []);

  if (loading) return <div className="h-64 animate-pulse bg-beige" />;

  const cards = [
    { label: 'Total Orders', value: stats.orders },
    { label: 'Pending Orders', value: stats.pending },
    { label: 'Delivered', value: stats.delivered },
    {
      label: 'Collected Revenue',
      value: formatINR(stats.revenue),
      sub: stats.pendingCod > 0 ? `COD pending: ${formatINR(stats.pendingCod)}` : undefined,
    },
    { label: 'Products', value: stats.products },
  ];

  return (
    <div className="space-y-10">
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="border border-charcoal/10 bg-white p-5">
            <p className="text-[10px] uppercase tracking-widest2 text-charcoal/50">{c.label}</p>
            <p className="mt-2 font-serif text-2xl">{c.value}</p>
            {c.sub && <p className="mt-1 text-[11px] text-charcoal/50">{c.sub}</p>}
          </div>
        ))}
      </div>

      <div>
        <h2 className="font-serif text-xl mb-4">Recent Orders</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-charcoal/60">No orders yet.</p>
        ) : (
          <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
            {recent.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span className="font-medium">{o.order_number}</span>
                <span className="text-charcoal/60">{o.shipping_address?.fullName ?? '—'}</span>
                <span className={`px-2 py-0.5 text-[10px] uppercase tracking-widest2 ${o.status === 'Delivered' ? 'bg-green-50 text-green-800' : 'bg-bronze/10 text-bronze-dark'}`}>{o.status}</span>
                <span>{formatINR(o.total)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Products ---------- */

function Products() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [originalVariants, setOriginalVariants] = useState<ProductVariant[]>([]);
  const [imagesText, setImagesText] = useState('');
  const [variantsText, setVariantsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  async function load() {
    const [{ data: p, error: pErr }, { data: c, error: cErr }] = await Promise.all([
      supabase.from('products').select('*, product_images(*), product_variants(*)').order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('sort_order'),
    ]);
    if (pErr || cErr) {
      setListError(pErr?.message ?? cErr?.message ?? 'Could not load products.');
    }
    setProducts((p ?? []) as Product[]);
    setCategories((c ?? []) as Category[]);
  }

  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing?.name || editing.base_price == null) {
      setError('Name and base price are required.');
      return;
    }
    setSaving(true);
    setError(null);
    const payload = {
      slug: editing.slug || slugify(editing.name),
      name: editing.name,
      tagline: editing.tagline || null,
      description: editing.description || null,
      specifications: editing.specifications || null,
      category_id: editing.category_id || null,
      base_price: Number(editing.base_price),
      mrp: editing.mrp ? Number(editing.mrp) : null,
      customizable: editing.customizable ?? false,
      featured: editing.featured ?? false,
      active: editing.active ?? true,
      stock: Number(editing.stock ?? 0),
    };
    const { data: savedProduct, error: err } = editing.id
      ? await supabase.from('products').update(payload).eq('id', editing.id).select('id').single()
      : await supabase.from('products').insert(payload).select('id').single();

    if (err || !savedProduct) {
      setSaving(false);
      setError(err?.message ?? 'Could not save product.');
      return;
    }

    const productId = savedProduct.id;

    // Persist product_images
    if (editing.id) {
      const { error: delImgErr } = await supabase.from('product_images').delete().eq('product_id', productId);
      if (delImgErr) {
        setSaving(false);
        setError(delImgErr.message);
        return;
      }
    }
    const cleanImages = imagesText
      .split('\n')
      .map((url) => url.trim())
      .filter(Boolean)
      .map((url, idx) => ({
        product_id: productId,
        url,
        alt_text: editing.name || null,
        sort_order: idx,
      }));
    if (cleanImages.length > 0) {
      const { error: insImgErr } = await supabase.from('product_images').insert(cleanImages);
      if (insImgErr) {
        setSaving(false);
        setError(insImgErr.message);
        return;
      }
    }

    // Persist product_variants (preserve existing IDs where present, delete removed ones)
    const cleanVariants = variantsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const [rawName, rawType, rawDelta, rawStock] = line.split('|');
        const name = (rawName ?? '').trim();
        const option_type = (rawType ?? '').trim() || 'size';
        const matched =
          originalVariants.find((v) => v.name === name && v.option_type === option_type) ??
          originalVariants[idx];
        return {
          id: matched?.id ?? crypto.randomUUID(),
          product_id: productId,
          name,
          option_type,
          price_delta: Number(rawDelta) || 0,
          stock: Math.max(0, Number(rawStock) || 0),
          sort_order: idx,
        };
      })
      .filter((v) => v.name.length > 0);

    const nextIds = new Set(cleanVariants.map((v) => v.id));
    const removedIds = originalVariants.map((v) => v.id).filter((id) => !nextIds.has(id));
    if (removedIds.length > 0) {
      const { error: delVarErr } = await supabase.from('product_variants').delete().in('id', removedIds);
      if (delVarErr) {
        setSaving(false);
        setError(delVarErr.message);
        return;
      }
    }
    if (cleanVariants.length > 0) {
      const { error: upsertVarErr } = await supabase.from('product_variants').upsert(cleanVariants);
      if (upsertVarErr) {
        setSaving(false);
        setError(upsertVarErr.message);
        return;
      }
    }

    setSaving(false);
    setEditing(null);
    setOriginalVariants([]);
    setImagesText('');
    setVariantsText('');
    load();
  }

  async function archive(p: Product) {
    setListError(null);
    const { error: err } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id);
    if (err) {
      setListError(err.message);
      return;
    }
    load();
  }

  async function deleteProduct(p: Product) {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    setListError(null);
    const { error: err } = await supabase.from('products').delete().eq('id', p.id);
    if (err) {
      setListError(err.message);
      return;
    }
    load();
  }

  return (
    <div className="space-y-6">
      <button
        onClick={() => {
          setOriginalVariants([]);
          setImagesText('');
          setVariantsText('');
          setError(null);
          setEditing({ name: '', base_price: 0, stock: 0, active: true });
        }}
        className="btn-primary"
      >
        <Plus size={15} /> Add Product
      </button>
      {listError && <p className="text-sm text-red-700">{listError}</p>}

      {editing && (
        <div className="border border-charcoal/15 bg-white p-6">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-serif text-lg">{editing.id ? 'Edit Product' : 'New Product'}</h3>
            <button onClick={() => setEditing(null)} aria-label="Close"><X size={18} /></button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" value={editing.name ?? ''} onChange={(v) => setEditing((e) => ({ ...e!, name: v }))} />
            <Field label="Slug (auto if blank)" value={editing.slug ?? ''} onChange={(v) => setEditing((e) => ({ ...e!, slug: v }))} />
            <Field label="Tagline" value={editing.tagline ?? ''} onChange={(v) => setEditing((e) => ({ ...e!, tagline: v }))} />
            <div>
              <label className="label-field">Category</label>
              <select
                value={editing.category_id ?? ''}
                onChange={(e) => setEditing((ed) => ({ ...ed!, category_id: e.target.value || null }))}
                className="input-field"
              >
                <option value="">— None —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <Field label="Base Price (₹)" type="number" value={String(editing.base_price ?? '')} onChange={(v) => setEditing((e) => ({ ...e!, base_price: Number(v) }))} />
            <Field label="MRP (₹, optional)" type="number" value={editing.mrp != null ? String(editing.mrp) : ''} onChange={(v) => setEditing((e) => ({ ...e!, mrp: v ? Number(v) : null }))} />
            <Field label="Stock" type="number" value={String(editing.stock ?? 0)} onChange={(v) => setEditing((e) => ({ ...e!, stock: Number(v) }))} />
            <div className="flex items-end gap-6 pb-1">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.customizable ?? false} onChange={(e) => setEditing((ed) => ({ ...ed!, customizable: e.target.checked }))} className="h-4 w-4 accent-[#A67C52]" />
                Customizable
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.featured ?? false} onChange={(ed) => setEditing((e) => ({ ...e!, featured: ed.target.checked }))} className="h-4 w-4 accent-[#A67C52]" />
                Featured
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.active ?? true} onChange={(e) => setEditing((ed) => ({ ...ed!, active: e.target.checked }))} className="h-4 w-4 accent-[#A67C52]" />
                Active
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="label-field">Description</label>
              <textarea rows={3} value={editing.description ?? ''} onChange={(e) => setEditing((ed) => ({ ...ed!, description: e.target.value }))} className="input-field resize-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="label-field">Specifications (one per line)</label>
              <textarea rows={3} value={editing.specifications ?? ''} onChange={(e) => setEditing((ed) => ({ ...ed!, specifications: e.target.value }))} className="input-field resize-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="label-field">Image URLs (one per line)</label>
              <textarea
                rows={3}
                value={imagesText}
                onChange={(e) => setImagesText(e.target.value)}
                className="input-field resize-none"
                placeholder="https://..."
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label-field">Variants — "Name|type|price delta|stock" per line</label>
              <textarea
                rows={3}
                value={variantsText}
                onChange={(e) => setVariantsText(e.target.value)}
                className="input-field resize-none"
                placeholder={'Small|size|0|20\nMedium|size|0|30'}
              />
            </div>
          </div>
          {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
          <button onClick={save} disabled={saving} className="btn-primary mt-6">
            {saving ? <Loader2 size={15} className="animate-spin" /> : 'Save Product'}
          </button>
        </div>
      )}

      <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
        {products.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
            <div className="h-12 w-10 shrink-0 overflow-hidden bg-beige">
              {p.product_images?.[0] && <img src={p.product_images[0].url} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{p.name}</p>
              <p className="text-xs text-charcoal/50">
                {formatINR(p.base_price)} · Stock {p.stock} · {p.customizable ? 'Customizable' : 'Standard'} · {p.active ? 'Active' : 'Archived'}
              </p>
            </div>
            <button
              onClick={() => {
                setError(null);
                const sortedImages = (p.product_images ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);
                const sortedVariants = (p.product_variants ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);
                setOriginalVariants(sortedVariants);
                setImagesText(sortedImages.map((i) => i.url).join('\n'));
                setVariantsText(sortedVariants.map((v) => `${v.name}|${v.option_type}|${v.price_delta}|${v.stock}`).join('\n'));
                setEditing({
                  ...p,
                  product_images: sortedImages,
                  product_variants: sortedVariants,
                });
              }}
              className="text-[11px] uppercase tracking-widest2 text-charcoal/60 hover:text-bronze transition-colors"
            >
              Edit
            </button>
            <button onClick={() => archive(p)} className="text-[11px] uppercase tracking-widest2 text-charcoal/60 hover:text-bronze transition-colors">{p.active ? 'Archive' : 'Restore'}</button>
            <button onClick={() => deleteProduct(p)} aria-label="Delete product" className="text-charcoal/40 hover:text-red-700 transition-colors"><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Orders ---------- */

function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, OrderItem[]>>({});
  const [orderError, setOrderError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await supabase.from('orders').select('*').order('created_at', { ascending: false });
    if (error) {
      setOrderError(error.message);
      return;
    }
    setOrders((data ?? []) as Order[]);
  }

  useEffect(() => { load(); }, []);

  async function toggle(id: string) {
    setExpandedId((cur) => (cur === id ? null : id));
    if (!items[id]) {
      const { data, error } = await supabase.from('order_items').select('*').eq('order_id', id);
      if (error) {
        setOrderError(error.message);
        return;
      }
      const hydrated = await Promise.all(
        ((data ?? []) as OrderItem[]).map(async (item) => {
          if (item.customization?.imagePaths?.length) {
            const signedUrls = await resolveDesignImageUrls(item.customization.imagePaths);
            if (signedUrls.length > 0) {
              return {
                ...item,
                customization_image_url: signedUrls[0],
                customization: { ...item.customization, imageUrls: signedUrls },
              };
            }
          }
          return item;
        })
      );
      setItems((prev) => ({ ...prev, [id]: hydrated }));
    }
  }

  async function setStatus(order: Order, status: OrderStatus) {
    setOrderError(null);
    const { error } = await supabase.from('orders').update({ status }).eq('id', order.id);
    if (error) {
      setOrderError(error.message);
      return;
    }
    load();
  }

  async function updateTracking(order: Order, trackingNumber: string) {
    setOrderError(null);
    const { error } = await supabase
      .from('orders')
      .update({ tracking_number: trackingNumber.trim() || null })
      .eq('id', order.id);
    if (error) {
      setOrderError(error.message);
      return;
    }
    load();
  }

  async function updateCodPaymentStatus(order: Order, paymentStatus: string) {
    setOrderError(null);
    const { error } = await supabase.rpc('admin_update_cod_payment_status', {
      p_order_id: order.id,
      p_payment_status: paymentStatus,
    });
    if (error) {
      setOrderError(error.message);
      return;
    }
    load();
  }

  return (
    <div className="space-y-3">
      {orderError && <p className="text-sm text-red-700">{orderError}</p>}
      {orders.length === 0 && <p className="text-sm text-charcoal/60">No orders yet.</p>}
      {orders.map((o) => (
        <div key={o.id} className="border border-charcoal/10 bg-white">
          <button onClick={() => toggle(o.id)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left text-sm">
            <div>
              <p className="font-medium">{o.order_number}</p>
              <p className="text-xs text-charcoal/50">
                {o.shipping_address?.fullName ?? '—'} · {new Date(o.created_at).toLocaleDateString('en-IN')} · {o.payment_method === 'cod' ? 'COD' : 'Razorpay'} ({o.payment_status})
              </p>
            </div>
            <span className="px-2 py-0.5 text-[10px] uppercase tracking-widest2 bg-bronze/10 text-bronze-dark">{o.status}</span>
            <span className="font-medium">{formatINR(o.total)}</span>
          </button>
          {expandedId === o.id && (
            <div className="border-t border-charcoal/10 px-5 py-5">
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="text-sm">
                  <h4 className="label-field">Delivery Address</h4>
                  <p className="leading-relaxed text-charcoal/70">
                    {o.shipping_address?.fullName}<br />
                    {o.shipping_address?.line1}{o.shipping_address?.line2 ? `, ${o.shipping_address.line2}` : ''}<br />
                    {o.shipping_address?.city}, {o.shipping_address?.state} — {o.shipping_address?.pincode}<br />
                    {o.shipping_address?.phone} · {o.shipping_address?.email}
                  </p>
                </div>
                <div className="text-sm">
                  <h4 className="label-field">Update Status</h4>
                  <select
                    value={o.status}
                    onChange={(e) => setStatus(o, e.target.value as OrderStatus)}
                    className="input-field"
                  >
                    {ORDER_STATUSES.map((s) => (
                      <option
                        key={s}
                        value={s}
                        disabled={
                          (o.status === 'Refunded' && s !== 'Refunded') ||
                          (Boolean(o.stock_released_at) && !['Cancelled', 'Refund Initiated', 'Refunded'].includes(s))
                        }
                      >
                        {s}
                      </option>
                    ))}
                  </select>
                  <label className="label-field mt-4">Tracking Number</label>
                  <input
                    defaultValue={o.tracking_number ?? ''}
                    onBlur={(e) => updateTracking(o, e.target.value)}
                    className="input-field"
                    placeholder="AWB / courier reference"
                  />
                  {o.payment_method === 'cod' && (
                    <div className="mt-4">
                      <label className="label-field">COD Payment Status</label>
                      <select
                        value={o.payment_status}
                        onChange={(e) => updateCodPaymentStatus(o, e.target.value)}
                        className="input-field"
                      >
                        <option value="pending">Pending Collection</option>
                        <option value="paid" disabled={o.status === 'Cancelled'}>Paid (Cash Collected)</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-6 text-sm">
                <h4 className="label-field">Items &amp; Customization</h4>
                <div className="space-y-3">
                  {(items[o.id] ?? []).map((item) => (
                    <div key={item.id} className="flex items-start gap-4 border border-charcoal/10 p-4">
                      {item.customization_image_url && (
                        <img src={item.customization_image_url} alt="Customer design" className="h-16 w-16 border border-charcoal/10 object-cover" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{item.product_name}{item.variant_name ? ` · ${item.variant_name}` : ''}</p>
                        <p className="text-xs text-charcoal/50">Qty {item.quantity} · {formatINR(item.unit_price)}</p>
                        {item.customization?.text && <p className="mt-1 text-xs text-charcoal/70">Text: "{item.customization.text}" ({item.customization.font}, {item.customization.printSide} print)</p>}
                        {item.customization?.notes && <p className="text-xs text-charcoal/70">Notes: {item.customization.notes}</p>}
                        {(item.customization?.imageUrls?.length ?? 0) > 0 && (
                          <div className="mt-2 flex gap-2">
                            {item.customization?.imageUrls?.map((u: string) => (
                              <a key={u} href={u} target="_blank" rel="noopener noreferrer">
                                <img src={u} alt="Design" className="h-12 w-12 border border-charcoal/10 object-cover" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- Coupons ---------- */

function Coupons() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [form, setForm] = useState({ code: '', discount_type: 'percent' as 'percent' | 'fixed', discount_value: 10, min_order_value: 0 });
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error: err } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
    if (err) setError(err.message);
    setCoupons((data ?? []) as Coupon[]);
  }

  useEffect(() => { load(); }, []);

  async function create() {
    if (!form.code.trim()) {
      setError('Coupon code is required.');
      return;
    }
    if (form.discount_value <= 0 || (form.discount_type === 'percent' && form.discount_value > 100)) {
      setError('Enter a valid discount value (1-100% for percent, > 0 for fixed).');
      return;
    }
    if (form.min_order_value < 0) {
      setError('Minimum order value cannot be negative.');
      return;
    }
    const { error: err } = await supabase.from('coupons').insert({
      code: form.code.trim().toUpperCase(),
      discount_type: form.discount_type,
      discount_value: Number(form.discount_value),
      min_order_value: Number(form.min_order_value),
      active: true,
    });
    if (err) setError(err.message);
    else {
      setForm({ code: '', discount_type: 'percent', discount_value: 10, min_order_value: 0 });
      setError(null);
      load();
    }
  }

  async function toggle(c: Coupon) {
    const { error: err } = await supabase.from('coupons').update({ active: !c.active }).eq('id', c.id);
    if (err) {
      setError(err.message);
      return;
    }
    load();
  }

  return (
    <div className="space-y-8">
      <div className="border border-charcoal/15 bg-white p-6">
        <h3 className="font-serif text-lg mb-5">New Coupon</h3>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Code" value={form.code} onChange={(v) => setForm((f) => ({ ...f, code: v.toUpperCase() }))} />
          <div>
            <label className="label-field">Type</label>
            <select value={form.discount_type} onChange={(e) => setForm((f) => ({ ...f, discount_type: e.target.value as 'percent' | 'fixed' }))} className="input-field">
              <option value="percent">Percent %</option>
              <option value="fixed">Fixed ₹</option>
            </select>
          </div>
          <Field label="Value" type="number" value={String(form.discount_value)} onChange={(v) => setForm((f) => ({ ...f, discount_value: Number(v) }))} />
          <Field label="Min Order (₹)" type="number" value={String(form.min_order_value)} onChange={(v) => setForm((f) => ({ ...f, min_order_value: Number(v) }))} />
        </div>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        <button onClick={create} className="btn-primary mt-5">Create Coupon</button>
      </div>

      <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
        {coupons.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
            <span className="font-medium">{c.code}</span>
            <span className="text-charcoal/60">
              {c.discount_type === 'percent' ? `${c.discount_value}% off` : `${formatINR(c.discount_value)} off`} · min {formatINR(c.min_order_value)}
            </span>
            <button onClick={() => toggle(c)} className={`px-3 py-1 text-[10px] uppercase tracking-widest2 ${c.active ? 'bg-green-50 text-green-800' : 'bg-charcoal/10 text-charcoal/60'}`}>
              {c.active ? 'Active' : 'Inactive'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Moderation ---------- */

function Moderation() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [tForm, setTForm] = useState({ author_name: '', location: '', rating: 5, content: '' });
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [{ data: r, error: rErr }, { data: t, error: tErr }] = await Promise.all([
      supabase.from('reviews').select('*').order('created_at', { ascending: false }),
      supabase.from('testimonials').select('*').order('created_at', { ascending: false }),
    ]);
    if (rErr || tErr) {
      setError(rErr?.message ?? tErr?.message ?? 'Could not load reviews.');
    }
    setReviews((r ?? []) as Review[]);
    setTestimonials((t ?? []) as Testimonial[]);
  }

  useEffect(() => { load(); }, []);

  async function setReviewApproved(r: Review, approved: boolean) {
    setError(null);
    const { error: err } = await supabase.from('reviews').update({ approved }).eq('id', r.id);
    if (err) {
      setError(err.message);
      return;
    }
    load();
  }

  async function setTestimonialApproved(t: Testimonial, approved: boolean) {
    setError(null);
    const { error: err } = await supabase.from('testimonials').update({ approved }).eq('id', t.id);
    if (err) {
      setError(err.message);
      return;
    }
    load();
  }

  async function addTestimonial() {
    if (!tForm.author_name.trim() || !tForm.content.trim()) return;
    setError(null);
    const { error: err } = await supabase
      .from('testimonials')
      .insert({ ...tForm, approved: true, location: tForm.location || null });
    if (err) {
      setError(err.message);
      return;
    }
    setTForm({ author_name: '', location: '', rating: 5, content: '' });
    load();
  }

  return (
    <div className="space-y-10">
      {error && <p className="text-sm text-red-700">{error}</p>}
      <section>
        <h2 className="font-serif text-xl mb-5">Product Reviews</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-charcoal/60">No customer reviews yet. Genuine reviews appear here for approval.</p>
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border border-charcoal/10 bg-white p-5 text-sm">
                <div>
                  <p className="font-medium">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</p>
                  {r.comment && <p className="mt-1 text-charcoal/70">{r.comment}</p>}
                  <p className="mt-1 text-xs text-charcoal/50">{new Date(r.created_at).toLocaleDateString('en-IN')}</p>
                </div>
                <button onClick={() => setReviewApproved(r, !r.approved)} className={`px-3 py-1 text-[10px] uppercase tracking-widest2 ${r.approved ? 'bg-green-50 text-green-800' : 'bg-charcoal/10 text-charcoal/60'}`}>
                  {r.approved ? 'Approved' : 'Pending'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="font-serif text-xl mb-5">Homepage Testimonials</h2>
        <div className="border border-charcoal/15 bg-white p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Author Name" value={tForm.author_name} onChange={(v) => setTForm((f) => ({ ...f, author_name: v }))} />
            <Field label="Location" value={tForm.location} onChange={(v) => setTForm((f) => ({ ...f, location: v }))} />
            <Field label="Rating (1-5)" type="number" value={String(tForm.rating)} onChange={(v) => setTForm((f) => ({ ...f, rating: Number(v) }))} />
          </div>
          <div className="mt-4">
            <label className="label-field">Content</label>
            <textarea rows={2} value={tForm.content} onChange={(e) => setTForm((f) => ({ ...f, content: e.target.value }))} className="input-field resize-none" />
          </div>
          <button onClick={addTestimonial} className="btn-outline mt-4">Add Testimonial</button>
          <p className="mt-3 text-xs text-charcoal/50">
            Add real customer feedback only — testimonials appear on the homepage once approved.
          </p>
        </div>
        <div className="mt-5 space-y-3">
          {testimonials.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 border border-charcoal/10 bg-white p-5 text-sm">
              <div>
                <p className="font-medium">{t.author_name}{t.location ? ` · ${t.location}` : ''}</p>
                <p className="text-charcoal/70">"{t.content}"</p>
              </div>
              <button onClick={() => setTestimonialApproved(t, !t.approved)} className={`px-3 py-1 text-[10px] uppercase tracking-widest2 ${t.approved ? 'bg-green-50 text-green-800' : 'bg-charcoal/10 text-charcoal/60'}`}>
                {t.approved ? 'Approved' : 'Hidden'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div>
      <label className="label-field">{label}</label>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} className="input-field" />
    </div>
  );
}
