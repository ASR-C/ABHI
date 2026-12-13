import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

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

export function RecentlyViewed() {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [products, setProducts] = useState<{ slug: string; name: string; price: number; image: string | null }[]>([]);

  useEffect(() => {
    const recent = getRecentlyViewed();
    setSlugs(recent);
  }, []);

  useEffect(() => {
    if (slugs.length === 0) return;
    (async () => {
      const { supabase } = await import('@/lib/supabase');
      const { data } = await supabase
        .from('products')
        .select('slug, name, base_price, product_images(url, sort_order)')
        .eq('active', true)
        .in('slug', slugs);
      if (!data) return;
      const ordered = slugs
        .map((s) => data.find((d: any) => d.slug === s))
        .filter(Boolean)
        .map((p: any) => ({
          slug: p.slug,
          name: p.name,
          price: p.base_price,
          image: p.product_images?.slice().sort((a: any, b: any) => a.sort_order - b.sort_order)[0]?.url ?? null,
        }));
      setProducts(ordered);
    })();
  }, [slugs]);

  if (products.length === 0) return null;

  return (
    <section className="container-page py-14">
      <h2 className="eyebrow mb-8">Recently Viewed</h2>
      <div className="flex gap-6 overflow-x-auto no-scrollbar pb-2">
        {products.map((p) => (
          <Link key={p.slug} to={`/product/${p.slug}`} className="group w-36 shrink-0 sm:w-44">
            <div className="mb-3 aspect-[4/5] overflow-hidden bg-beige">
              {p.image && (
                <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              )}
            </div>
            <p className="truncate text-sm">{p.name}</p>
            <p className="text-xs text-charcoal/60">₹{p.price.toLocaleString('en-IN')}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
