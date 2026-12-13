import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from '@/components/Reveal';
import { fetchCategories } from '@/lib/services';
import type { Category } from '@/types';

export function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(console.error);
  }, []);

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-10">
        <p className="eyebrow mb-3">Collections</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium">Shop by Category</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-charcoal/60">
          Six curated collections of customizable merchandise — each product can carry your photos, names and words.
        </p>
      </div>
      <div className="grid gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((cat, i) => (
          <Reveal key={cat.id} delay={i * 50}>
            <Link to={`/shop?category=${cat.slug}`} className="group relative block overflow-hidden bg-beige">
              <div className="aspect-[4/3] w-full">
                {cat.image_url && (
                  <img src={cat.image_url} alt={cat.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                )}
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-charcoal/70 via-charcoal/10 to-transparent" />
              <div className="absolute bottom-0 left-0 p-6">
                <h2 className="font-serif text-xl text-white">{cat.name}</h2>
                {cat.description && <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-white/70">{cat.description}</p>}
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

export function CustomizeHub() {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-10">
        <p className="eyebrow mb-3">Customization Studio</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium">Customize Your Product</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-charcoal/60">
          Pick any customizable product, upload your design, add your text and see a live preview. Every customization
          is saved with your order.
        </p>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <Link to="/shop?category=custom-clothing" className="btn-primary">Customize Clothing</Link>
        <Link to="/shop?category=personalized-mugs" className="btn-outline">Customize Mugs</Link>
        <Link to="/shop?category=bottles-drinkware" className="btn-outline">Customize Bottles</Link>
      </div>
      <AllCustomizable />
    </div>
  );
}

function AllCustomizable() {
  const [products, setProducts] = useState<import('@/types').Product[]>([]);
  useEffect(() => {
    import('@/lib/services').then(({ fetchProducts }) => fetchProducts({}).then((all) => setProducts(all.filter((p) => p.customizable)))).catch(console.error);
  }, []);

  return (
    <div className="mt-14">
      <h2 className="font-serif text-2xl font-medium mb-8">Everything Customizable</h2>
      <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        {products.map((p) => (
          <Link key={p.id} to={`/customize/${p.slug}`} className="group block">
            <div className="mb-4 aspect-[4/5] overflow-hidden bg-beige">
              {p.product_images?.[0] && (
                <img src={p.product_images[0].url} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              )}
            </div>
            <h3 className="font-serif text-base">{p.name}</h3>
            <p className="mt-1 text-sm text-charcoal/60">From ₹{p.base_price.toLocaleString('en-IN')}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
