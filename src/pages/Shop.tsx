import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import { ProductCard } from '@/components/ProductCard';
import { Reveal } from '@/components/Reveal';
import { fetchProducts, fetchCategories } from '@/lib/services';
import type { Category, Product } from '@/types';

const SORT_OPTIONS = [
  { value: 'featured', label: 'Popularity' },
  { value: 'newest', label: 'Newest Arrivals' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
];

const PAGE_SIZE = 24;

export function Shop() {
  const [params, setParams] = useSearchParams();
  const categorySlug = params.get('category') ?? '';
  const search = params.get('q') ?? '';
  const sort = params.get('sort') ?? 'featured';

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(console.error);
  }, []);

  useEffect(() => {
    setLoading(true);
    const cap = Number(maxPrice);
    fetchProducts({
      categorySlug: categorySlug || undefined,
      search: search || undefined,
      sort,
      maxPrice: cap > 0 ? cap : undefined,
      inStockOnly,
      limit: PAGE_SIZE + 1,
      offset: 0,
    })
      .then((p) => {
        setHasMore(p.length > PAGE_SIZE);
        setProducts(p.slice(0, PAGE_SIZE));
        setLoading(false);
      })
      .catch((e) => {
        console.error(e);
        setLoading(false);
      });
  }, [categorySlug, search, sort, maxPrice, inStockOnly]);

  async function loadMore() {
    setLoadingMore(true);
    const cap = Number(maxPrice);
    try {
      const next = await fetchProducts({
        categorySlug: categorySlug || undefined,
        search: search || undefined,
        sort,
        maxPrice: cap > 0 ? cap : undefined,
        inStockOnly,
        limit: PAGE_SIZE + 1,
        offset: products.length,
      });
      setHasMore(next.length > PAGE_SIZE);
      setProducts((prev) => [...prev, ...next.slice(0, PAGE_SIZE)]);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingMore(false);
    }
  }

  const visible = products;

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const activeCategory = categories.find((c) => c.slug === categorySlug);

  const filtersPanel = (
    <div className="space-y-8">
      <div>
        <h3 className="label-field">Category</h3>
        <div className="space-y-2">
          <button
            onClick={() => setParam('category', '')}
            className={`block text-sm transition-colors ${!categorySlug ? 'text-bronze' : 'text-charcoal/70 hover:text-charcoal'}`}
          >
            All Products
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => setParam('category', c.slug)}
              className={`block text-sm transition-colors ${categorySlug === c.slug ? 'text-bronze' : 'text-charcoal/70 hover:text-charcoal'}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="label-field">Max Price</h3>
        <input
          type="number"
          min={0}
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="No limit"
          className="input-field"
        />
      </div>
      <div>
        <h3 className="label-field">Availability</h3>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-charcoal/80">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
            className="h-4 w-4 accent-[#A67C52]"
          />
          In stock only
        </label>
      </div>
    </div>
  );

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-10">
        <p className="eyebrow mb-3">{activeCategory ? 'Collection' : 'The Catalogue'}</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium">
          {activeCategory ? activeCategory.name : search ? `Results for "${search}"` : 'Shop All'}
        </h1>
        {activeCategory?.description && (
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-charcoal/60">{activeCategory.description}</p>
        )}
      </div>

      <div className="mb-8 flex items-center justify-between gap-3">
        <button
          onClick={() => setFiltersOpen(true)}
          className="inline-flex items-center gap-2 border border-charcoal/20 px-4 py-2.5 text-[12px] uppercase tracking-widest2 lg:hidden"
        >
          <SlidersHorizontal size={14} /> Filters
        </button>
        <p className="hidden text-xs text-charcoal/50 lg:block">{visible.length} products</p>
        <select
          value={sort}
          onChange={(e) => setParam('sort', e.target.value)}
          className="border border-charcoal/20 bg-white px-4 py-2.5 text-[12px] uppercase tracking-widest2 outline-none focus:border-bronze"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      <div className="flex gap-10">
        <aside className="hidden w-52 shrink-0 lg:block">{filtersPanel}</aside>

        <div className="min-w-0 flex-1">
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-[4/5] animate-pulse bg-beige" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="py-20 text-center">
              <p className="font-serif text-xl">Nothing matches those filters yet.</p>
              <p className="mt-2 text-sm text-charcoal/60">Try clearing the price filter or browsing another category.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
                {visible.map((p, i) => (
                  <Reveal key={p.id} delay={Math.min(i, 5) * 50}>
                    <ProductCard product={p} />
                  </Reveal>
                ))}
              </div>
              {hasMore && (
                <div className="mt-10 text-center">
                  <button onClick={loadMore} disabled={loadingMore} className="btn-outline">
                    {loadingMore ? 'Loading...' : 'Load More Products'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {filtersOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-charcoal/50" onClick={() => setFiltersOpen(false)} />
          <div className="absolute right-0 top-0 h-full w-4/5 max-w-sm overflow-y-auto bg-ivory p-6">
            <div className="mb-8 flex items-center justify-between">
              <span className="font-serif text-lg">Filters</span>
              <button onClick={() => setFiltersOpen(false)} aria-label="Close filters">
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>
            {filtersPanel}
            <button onClick={() => setFiltersOpen(false)} className="btn-primary mt-10 w-full">
              Show {visible.length} Products
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
