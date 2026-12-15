import { useEffect, useState } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { Loader2, Plus, Trash2, X, Download } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { getDesignSignedUrl, resolveDesignImageUrls } from '@/lib/services';
import { invokeRazorpay } from '@/lib/razorpay';
import { formatINR, slugify } from '@/lib/utils';
import { ORDER_STATUSES } from '@/types';
import type {
  AdminAuditLog,
  CancellationRefund,
  Category,
  Coupon,
  CustomizationJob,
  InventoryMovement,
  NewsletterSubscriber,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
  PaymentRecord,
  Product,
  ProductVariant,
  Review,
  Shipment,
  Testimonial,
} from '@/types';

type FaqRow = {
  id: string;
  question: string;
  answer: string;
  sort_order: number;
};

type Tab = 'overview' | 'products' | 'orders' | 'coupons' | 'catalog' | 'moderation' | 'ops';

const ORDERS_PAGE_SIZE = 25;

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
    { id: 'catalog', label: 'Categories & FAQs' },
    { id: 'moderation', label: 'Reviews & Testimonials' },
    { id: 'ops', label: 'Logs & Newsletter' },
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
      {tab === 'catalog' && <CatalogAdmin />}
      {tab === 'moderation' && <Moderation />}
      {tab === 'ops' && <OpsAndLogs />}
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
      const [{ data: orders, count: totalOrders, error: ordersErr }, { count: productCount, error: prodErr }] = await Promise.all([
        supabase
          .from('orders')
          .select('id, order_number, status, total, payment_method, payment_status, shipping_address, created_at', { count: 'exact' })
          .order('created_at', { ascending: false })
          .limit(500),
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
        orders: totalOrders ?? list.length,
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

    // Persist product_variants (preserve existing IDs strictly by matching name & option_type)
    const cleanVariants = variantsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const [rawName, rawType, rawDelta, rawStock] = line.split('|');
        const name = (rawName ?? '').trim();
        const option_type = (rawType ?? '').trim() || 'size';
        const matched = originalVariants.find(
          (v) => v.name.toLowerCase() === name.toLowerCase() && v.option_type.toLowerCase() === option_type.toLowerCase()
        );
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

type OrderDetailsBundle = {
  items: OrderItem[];
  history: OrderStatusHistory[];
  shipment: Shipment | null;
  payments: PaymentRecord[];
  refunds: CancellationRefund[];
  jobs: Record<string, CustomizationJob>;
};

function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, OrderDetailsBundle>>({});
  const [shipmentDrafts, setShipmentDrafts] = useState<Record<string, { carrier: string; trackingUrl: string }>>({});
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  async function load(offset = 0, append = false) {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .range(offset, offset + ORDERS_PAGE_SIZE);
    if (error) {
      setOrderError(error.message);
      return;
    }
    const rows = (data ?? []) as Order[];
    setHasMore(rows.length > ORDERS_PAGE_SIZE);
    const pageRows = rows.slice(0, ORDERS_PAGE_SIZE);
    setOrders((prev) => (append ? [...prev, ...pageRows] : pageRows));
  }

  useEffect(() => { load(); }, []);

  async function refreshOrderDetails(id: string) {
    const [itemsRes, histRes, shipRes, payRes, refRes] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', id),
      supabase.from('order_status_history').select('*').eq('order_id', id).order('created_at', { ascending: true }),
      supabase.from('shipments').select('*').eq('order_id', id).maybeSingle(),
      supabase.from('payments').select('*').eq('order_id', id).order('created_at', { ascending: false }),
      supabase.from('cancellations_and_refunds').select('*').eq('order_id', id).order('created_at', { ascending: false }),
    ]);
    if (itemsRes.error) {
      setOrderError(itemsRes.error.message);
      return;
    }
    const hydratedItems = await Promise.all(
      ((itemsRes.data ?? []) as OrderItem[]).map(async (item) => {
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
        if (item.customization_image_url && !item.customization_image_url.startsWith('http')) {
          const signedUrl = await getDesignSignedUrl(item.customization_image_url);
          if (signedUrl) {
            return { ...item, customization_image_url: signedUrl };
          }
        }
        return item;
      })
    );

    const jobsMap: Record<string, CustomizationJob> = {};
    const itemIds = hydratedItems.map((i) => i.id);
    if (itemIds.length > 0) {
      const { data: jobRows } = await supabase
        .from('customization_jobs')
        .select('*')
        .in('order_item_id', itemIds);
      for (const j of (jobRows ?? []) as CustomizationJob[]) {
        jobsMap[j.order_item_id] = j;
      }
    }

    const shipment = (shipRes.data as Shipment | null) ?? null;
    setShipmentDrafts((prev) => ({
      ...prev,
      [id]: {
        carrier: shipment?.carrier ?? '',
        trackingUrl: shipment?.tracking_url ?? '',
      },
    }));

    setDetails((prev) => ({
      ...prev,
      [id]: {
        items: hydratedItems,
        history: (histRes.data ?? []) as OrderStatusHistory[],
        shipment,
        payments: (payRes.data ?? []) as PaymentRecord[],
        refunds: (refRes.data ?? []) as CancellationRefund[],
        jobs: jobsMap,
      },
    }));
  }

  async function toggle(id: string) {
    setExpandedId((cur) => (cur === id ? null : id));
    if (!details[id]) {
      await refreshOrderDetails(id);
    }
  }

  async function setStatus(order: Order, status: OrderStatus) {
    setOrderError(null);
    const { error } = await supabase.from('orders').update({ status }).eq('id', order.id);
    if (error) {
      setOrderError(error.message);
      return;
    }
    await load();
    await refreshOrderDetails(order.id);
  }

  async function updateTracking(order: Order, trackingNumber: string) {
    setOrderError(null);
    const clean = trackingNumber.trim() || null;
    const { error } = await supabase
      .from('orders')
      .update({ tracking_number: clean })
      .eq('id', order.id);
    if (error) {
      setOrderError(error.message);
      return;
    }
    await load();
    await refreshOrderDetails(order.id);
  }

  async function saveShipmentMeta(order: Order) {
    setOrderError(null);
    const draft = shipmentDrafts[order.id] ?? { carrier: '', trackingUrl: '' };
    const { error } = await supabase.from('shipments').upsert(
      {
        order_id: order.id,
        carrier: draft.carrier.trim() || null,
        tracking_url: draft.trackingUrl.trim() || null,
        tracking_number: order.tracking_number,
      },
      { onConflict: 'order_id' }
    );
    if (error) {
      setOrderError(error.message);
      return;
    }
    await refreshOrderDetails(order.id);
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
    await load();
    await refreshOrderDetails(order.id);
  }

  async function initiateRazorpayRefund(order: Order) {
    const reason = window.prompt(`Enter refund reason for order ${order.order_number}:`, 'Customer refund approved');
    if (reason === null) return;
    setRefundingId(order.id);
    setOrderError(null);
    try {
      const res = await invokeRazorpay('refund', { orderNumber: order.order_number, reason });
      if (!res.ok) {
        throw new Error(res.data?.error || 'Could not process Razorpay refund.');
      }
      await load();
      await refreshOrderDetails(order.id);
    } catch (err: unknown) {
      setOrderError(err instanceof Error ? err.message : 'Refund failed.');
    } finally {
      setRefundingId(null);
    }
  }

  async function updateProofStatus(orderId: string, itemId: string, proofStatus: CustomizationJob['proof_status'], notes?: string) {
    setOrderError(null);
    const { error } = await supabase.from('customization_jobs').upsert(
      {
        order_item_id: itemId,
        proof_status: proofStatus,
        designer_notes: notes ?? details[orderId]?.jobs[itemId]?.designer_notes ?? null,
        reviewed_at: new Date().toISOString(),
      },
      { onConflict: 'order_item_id' }
    );
    if (error) {
      setOrderError(error.message);
      return;
    }
    await refreshOrderDetails(orderId);
  }

  return (
    <div className="space-y-3">
      {orderError && <p className="text-sm text-red-700">{orderError}</p>}
      {orders.length === 0 && <p className="text-sm text-charcoal/60">No orders yet.</p>}
      {orders.map((o) => {
        const bundle = details[o.id];
        const shipDraft = shipmentDrafts[o.id] ?? { carrier: '', trackingUrl: '' };
        return (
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
              <div className="border-t border-charcoal/10 px-5 py-5 space-y-6">
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="text-sm">
                    <h4 className="label-field">Delivery Address</h4>
                    <p className="leading-relaxed text-charcoal/70">
                      {o.shipping_address?.fullName}<br />
                      {o.shipping_address?.line1}{o.shipping_address?.line2 ? `, ${o.shipping_address.line2}` : ''}<br />
                      {o.shipping_address?.city}, {o.shipping_address?.state} — {o.shipping_address?.pincode}<br />
                      {o.shipping_address?.phone} · {o.shipping_address?.email}
                    </p>
                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <div>
                        <label className="label-field">Courier / Carrier</label>
                        <input
                          value={shipDraft.carrier}
                          onChange={(e) =>
                            setShipmentDrafts((p) => ({ ...p, [o.id]: { ...shipDraft, carrier: e.target.value } }))
                          }
                          className="input-field"
                          placeholder="e.g. Delhivery, BlueDart"
                        />
                      </div>
                      <div>
                        <label className="label-field">Tracking URL</label>
                        <input
                          value={shipDraft.trackingUrl}
                          onChange={(e) =>
                            setShipmentDrafts((p) => ({ ...p, [o.id]: { ...shipDraft, trackingUrl: e.target.value } }))
                          }
                          className="input-field"
                          placeholder="https://..."
                        />
                      </div>
                    </div>
                    <button type="button" onClick={() => saveShipmentMeta(o)} className="btn-outline mt-3 px-4 py-2 text-[11px]">
                      Save Courier Details
                    </button>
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
                            (Boolean(o.stock_released_at) && !['Cancelled', 'Refund Initiated', 'Refunded'].includes(s)) ||
                            (o.payment_method === 'razorpay' && o.payment_status !== 'paid' && !['Pending', 'Cancelled'].includes(s)) ||
                            (o.status === 'Cancelled' && !['Cancelled', 'Refund Initiated', 'Refunded'].includes(s))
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
                          <option value="refunded" disabled={o.payment_status === 'pending'}>Refunded</option>
                        </select>
                      </div>
                    )}
                    {o.payment_method === 'razorpay' && o.payment_status === 'paid' && (
                      <button
                        type="button"
                        disabled={refundingId === o.id}
                        onClick={() => initiateRazorpayRefund(o)}
                        className="btn-outline mt-4 px-4 py-2 text-[11px] text-red-700 border-red-200 hover:bg-red-700 hover:text-white"
                      >
                        {refundingId === o.id ? 'Processing Refund...' : 'Initiate Razorpay Refund'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-sm">
                  <h4 className="label-field">Items &amp; Customization</h4>
                  <div className="space-y-3">
                    {(bundle?.items ?? []).map((item) => {
                      const job = bundle?.jobs[item.id];
                      return (
                        <div key={item.id} className="flex flex-wrap items-start gap-4 border border-charcoal/10 p-4">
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
                          {item.customization && (
                            <div className="w-full sm:w-48">
                              <label className="label-field">Proof Status</label>
                              <select
                                value={job?.proof_status ?? 'pending_review'}
                                onChange={(e) =>
                                  updateProofStatus(o.id, item.id, e.target.value as CustomizationJob['proof_status'])
                                }
                                className="input-field py-2 text-xs"
                              >
                                <option value="pending_review">Pending Review</option>
                                <option value="approved">Approved</option>
                                <option value="revision_requested">Revision Requested</option>
                                <option value="printed">Printed</option>
                              </select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {bundle && (bundle.payments.length > 0 || bundle.refunds.length > 0 || bundle.history.length > 0) && (
                  <div className="grid gap-6 border-t border-charcoal/10 pt-4 text-xs text-charcoal/70 sm:grid-cols-2">
                    <div>
                      <p className="label-field">Payment &amp; Refund Log</p>
                      {bundle.payments.map((p) => (
                        <p key={p.id} className="mb-1">
                          {p.gateway} · {p.gateway_payment_id ?? p.gateway_order_id ?? 'pending'} · {p.status}
                          {p.failure_reason ? ` — ${p.failure_reason}` : ''}
                        </p>
                      ))}
                      {bundle.refunds.map((r) => (
                        <p key={r.id} className="mb-1 text-red-700">
                          {r.record_type} ({r.status}): {r.reason} · {formatINR(r.amount)}
                          {r.gateway_refund_id ? ` · ${r.gateway_refund_id}` : ''}
                        </p>
                      ))}
                    </div>
                    <div>
                      <p className="label-field">Status History</p>
                      <ul className="space-y-1">
                        {bundle.history.map((h) => (
                          <li key={h.id}>
                            {new Date(h.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} —{' '}
                            <span className="font-medium text-charcoal">{h.to_status}</span> ({h.actor_role})
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {hasMore && (
        <div className="pt-3 text-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={async () => {
              setLoadingMore(true);
              await load(orders.length, true);
              setLoadingMore(false);
            }}
            className="btn-outline"
          >
            {loadingMore ? 'Loading...' : 'Load More Orders'}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Coupons ---------- */

function Coupons() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [form, setForm] = useState({
    code: '',
    discount_type: 'percent' as 'percent' | 'fixed',
    discount_value: 10,
    min_order_value: 0,
    max_uses: '',
    max_uses_per_user: '',
    first_order_only: false,
  });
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
    const maxUses = form.max_uses.trim() ? Number(form.max_uses) : null;
    const maxUsesPerUser = form.max_uses_per_user.trim() ? Number(form.max_uses_per_user) : null;
    const { error: err } = await supabase.from('coupons').insert({
      code: form.code.trim().toUpperCase(),
      discount_type: form.discount_type,
      discount_value: Number(form.discount_value),
      min_order_value: Number(form.min_order_value),
      max_uses: maxUses && maxUses > 0 ? maxUses : null,
      max_uses_per_user: maxUsesPerUser && maxUsesPerUser > 0 ? maxUsesPerUser : null,
      first_order_only: form.first_order_only,
      active: true,
    });
    if (err) setError(err.message);
    else {
      setForm({
        code: '',
        discount_type: 'percent',
        discount_value: 10,
        min_order_value: 0,
        max_uses: '',
        max_uses_per_user: '',
        first_order_only: false,
      });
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
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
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
          <Field label="Max Uses (opt.)" type="number" value={form.max_uses} onChange={(v) => setForm((f) => ({ ...f, max_uses: v }))} />
          <Field label="Per User Limit" type="number" value={form.max_uses_per_user} onChange={(v) => setForm((f) => ({ ...f, max_uses_per_user: v }))} />
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-charcoal/80">
          <input
            type="checkbox"
            checked={form.first_order_only}
            onChange={(e) => setForm((f) => ({ ...f, first_order_only: e.target.checked }))}
            className="h-4 w-4 accent-[#A67C52]"
          />
          First order only
        </label>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
        <button onClick={create} className="btn-primary mt-5">Create Coupon</button>
      </div>

      <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
        {coupons.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
            <span className="font-medium">{c.code}</span>
            <span className="text-charcoal/60">
              {c.discount_type === 'percent' ? `${c.discount_value}% off` : `${formatINR(c.discount_value)} off`} · min {formatINR(c.min_order_value)}
              {' '}· used {c.used_count ?? 0}{c.max_uses != null ? `/${c.max_uses}` : ''}
              {c.first_order_only ? ' · First order' : ''}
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

/* ---------- Categories & FAQs ---------- */

function CatalogAdmin() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [faqs, setFaqs] = useState<FaqRow[]>([]);
  const [catForm, setCatForm] = useState<Partial<Category> & { id?: string }>({ name: '', slug: '', description: '', image_url: '', sort_order: 0, active: true });
  const [faqForm, setFaqForm] = useState<Partial<FaqRow>>({ question: '', answer: '', sort_order: 0 });
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [{ data: cats, error: cErr }, { data: faqRows, error: fErr }] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order'),
      supabase.from('faqs').select('*').order('sort_order'),
    ]);
    if (cErr || fErr) setError(cErr?.message ?? fErr?.message ?? 'Load failed.');
    setCategories((cats ?? []) as Category[]);
    setFaqs((faqRows ?? []) as FaqRow[]);
  }

  useEffect(() => { load(); }, []);

  async function saveCategory() {
    if (!catForm.name?.trim()) {
      setError('Category name is required.');
      return;
    }
    setError(null);
    const payload = {
      name: catForm.name.trim(),
      slug: (catForm.slug ?? '').trim() || slugify(catForm.name),
      description: catForm.description?.trim() || null,
      image_url: catForm.image_url?.trim() || null,
      sort_order: Number(catForm.sort_order ?? 0),
      active: catForm.active ?? true,
    };
    const { error: err } = catForm.id
      ? await supabase.from('categories').update(payload).eq('id', catForm.id)
      : await supabase.from('categories').insert(payload);
    if (err) {
      setError(err.message);
      return;
    }
    setCatForm({ name: '', slug: '', description: '', image_url: '', sort_order: 0, active: true });
    load();
  }

  async function deleteCategory(id: string) {
    if (!confirm('Delete this category? Products in it will remain uncategorized.')) return;
    const { error: err } = await supabase.from('categories').delete().eq('id', id);
    if (err) setError(err.message);
    else load();
  }

  async function saveFaq() {
    if (!faqForm.question?.trim() || !faqForm.answer?.trim()) {
      setError('FAQ question and answer are required.');
      return;
    }
    setError(null);
    const payload = {
      question: faqForm.question.trim(),
      answer: faqForm.answer.trim(),
      sort_order: Number(faqForm.sort_order ?? 0),
    };
    const { error: err } = faqForm.id
      ? await supabase.from('faqs').update(payload).eq('id', faqForm.id)
      : await supabase.from('faqs').insert(payload);
    if (err) {
      setError(err.message);
      return;
    }
    setFaqForm({ question: '', answer: '', sort_order: 0 });
    load();
  }

  async function deleteFaq(id: string) {
    const { error: err } = await supabase.from('faqs').delete().eq('id', id);
    if (err) setError(err.message);
    else load();
  }

  return (
    <div className="space-y-12">
      {error && <p className="text-sm text-red-700">{error}</p>}
      <section className="space-y-5">
        <h2 className="font-serif text-xl">Categories</h2>
        <div className="border border-charcoal/15 bg-white p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Name" value={catForm.name ?? ''} onChange={(v) => setCatForm((f) => ({ ...f, name: v }))} />
            <Field label="Slug" value={catForm.slug ?? ''} onChange={(v) => setCatForm((f) => ({ ...f, slug: v }))} />
            <Field label="Image URL" value={catForm.image_url ?? ''} onChange={(v) => setCatForm((f) => ({ ...f, image_url: v }))} />
            <Field label="Sort Order" type="number" value={String(catForm.sort_order ?? 0)} onChange={(v) => setCatForm((f) => ({ ...f, sort_order: Number(v) }))} />
          </div>
          <div>
            <label className="label-field">Description</label>
            <input value={catForm.description ?? ''} onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))} className="input-field" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={catForm.active ?? true}
              onChange={(e) => setCatForm((f) => ({ ...f, active: e.target.checked }))}
              className="h-4 w-4 accent-[#A67C52]"
            />
            Active in storefront
          </label>
          <div className="flex gap-3">
            <button type="button" onClick={saveCategory} className="btn-primary">
              {catForm.id ? 'Update Category' : 'Add Category'}
            </button>
            {catForm.id && (
              <button type="button" onClick={() => setCatForm({ name: '', slug: '', description: '', image_url: '', sort_order: 0, active: true })} className="btn-outline">
                Cancel
              </button>
            )}
          </div>
        </div>
        <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
          {categories.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
              <div>
                <p className="font-medium">{c.name} <span className="text-xs text-charcoal/40">({c.slug})</span></p>
                <p className="text-xs text-charcoal/50">Order {c.sort_order} · {c.active === false ? 'Hidden' : 'Active'}</p>
              </div>
              <div className="flex gap-4">
                <button type="button" onClick={() => setCatForm(c)} className="text-[11px] uppercase tracking-widest2 text-charcoal/60 hover:text-bronze">Edit</button>
                <button type="button" onClick={() => deleteCategory(c.id)} aria-label="Delete category" className="text-charcoal/40 hover:text-red-700"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="font-serif text-xl">FAQs</h2>
        <div className="border border-charcoal/15 bg-white p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Question" value={faqForm.question ?? ''} onChange={(v) => setFaqForm((f) => ({ ...f, question: v }))} />
            <Field label="Sort Order" type="number" value={String(faqForm.sort_order ?? 0)} onChange={(v) => setFaqForm((f) => ({ ...f, sort_order: Number(v) }))} />
          </div>
          <div>
            <label className="label-field">Answer</label>
            <textarea rows={2} value={faqForm.answer ?? ''} onChange={(e) => setFaqForm((f) => ({ ...f, answer: e.target.value }))} className="input-field resize-none" />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={saveFaq} className="btn-primary">
              {faqForm.id ? 'Update FAQ' : 'Add FAQ'}
            </button>
            {faqForm.id && (
              <button type="button" onClick={() => setFaqForm({ question: '', answer: '', sort_order: 0 })} className="btn-outline">
                Cancel
              </button>
            )}
          </div>
        </div>
        <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
          {faqs.map((f) => (
            <div key={f.id} className="flex items-start justify-between gap-4 px-5 py-4 text-sm">
              <div>
                <p className="font-medium">{f.question}</p>
                <p className="mt-1 text-xs text-charcoal/60">{f.answer}</p>
              </div>
              <div className="flex shrink-0 gap-4">
                <button type="button" onClick={() => setFaqForm(f)} className="text-[11px] uppercase tracking-widest2 text-charcoal/60 hover:text-bronze">Edit</button>
                <button type="button" onClick={() => deleteFaq(f.id)} aria-label="Delete FAQ" className="text-charcoal/40 hover:text-red-700"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      </section>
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

function OpsAndLogs() {
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [subRes, movRes, logRes] = await Promise.all([
      supabase.from('newsletter_subscribers').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('inventory_movements').select('*').order('created_at', { ascending: false }).limit(40),
      supabase.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(40),
    ]);
    if (subRes.error || movRes.error || logRes.error) {
      setError(subRes.error?.message ?? movRes.error?.message ?? logRes.error?.message ?? 'Load failed.');
    }
    setSubscribers((subRes.data ?? []) as NewsletterSubscriber[]);
    setMovements((movRes.data ?? []) as InventoryMovement[]);
    setLogs((logRes.data ?? []) as AdminAuditLog[]);
  }

  useEffect(() => { load(); }, []);

  async function removeSubscriber(id: string) {
    const { error: err } = await supabase.from('newsletter_subscribers').delete().eq('id', id);
    if (err) setError(err.message);
    else load();
  }

  function exportCsv() {
    const csv = ['email,subscribed_at', ...subscribers.map((s) => `"${s.email}","${s.created_at}"`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'newsletter-subscribers.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runDesignCleanup() {
    setCleaning(true);
    setCleanupMsg(null);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Session expired.');
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cleanup-designs`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Cleanup failed.');
      setCleanupMsg(`Cleaned up ${data?.cleaned ?? 0} abandoned design upload(s).`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setCleaning(false);
    }
  }

  return (
    <div className="space-y-10">
      {error && <p className="text-sm text-red-700">{error}</p>}

      <section className="border border-charcoal/10 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-serif text-lg">Storage Maintenance</h3>
          <p className="text-xs text-charcoal/60 mt-1">
            Remove abandoned design uploads older than 7 days that are not attached to any cart or order.
          </p>
          {cleanupMsg && <p className="mt-2 text-xs text-green-800">{cleanupMsg}</p>}
        </div>
        <button type="button" onClick={runDesignCleanup} disabled={cleaning} className="btn-outline">
          {cleaning ? 'Cleaning...' : 'Clean Orphaned Uploads'}
        </button>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-xl">Newsletter Subscribers ({subscribers.length})</h2>
          {subscribers.length > 0 && (
            <button type="button" onClick={exportCsv} className="btn-outline px-4 py-2 text-[11px]">
              <Download size={13} /> Export CSV
            </button>
          )}
        </div>
        {subscribers.length === 0 ? (
          <p className="text-sm text-charcoal/60">No newsletter subscribers yet.</p>
        ) : (
          <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white">
            {subscribers.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>{s.email}</span>
                <div className="flex items-center gap-4 text-xs text-charcoal/50">
                  <span>{new Date(s.created_at).toLocaleDateString('en-IN')}</span>
                  <button type="button" onClick={() => removeSubscriber(s.id)} aria-label="Remove subscriber" className="hover:text-red-700">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="font-serif text-xl mb-4">Recent Inventory Movements</h2>
        {movements.length === 0 ? (
          <p className="text-sm text-charcoal/60">No inventory movements recorded yet.</p>
        ) : (
          <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white text-xs">
            {movements.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="font-medium">{m.reason}</span>
                <span className={m.delta < 0 ? 'text-red-700' : 'text-green-800'}>
                  {m.delta > 0 ? `+${m.delta}` : m.delta} (bal: {m.balance_after})
                </span>
                <span className="text-charcoal/50">{new Date(m.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="font-serif text-xl mb-4">Admin Audit Log</h2>
        {logs.length === 0 ? (
          <p className="text-sm text-charcoal/60">No administrative actions recorded yet.</p>
        ) : (
          <div className="divide-y divide-charcoal/10 border border-charcoal/10 bg-white text-xs">
            {logs.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="font-medium">{l.action} · {l.table_name}</span>
                <span className="text-charcoal/60">role: {l.actor_role}</span>
                <span className="text-charcoal/50">{new Date(l.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
            ))}
          </div>
        )}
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
