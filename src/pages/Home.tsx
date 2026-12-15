import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Star, Plus, Minus, ShieldCheck, Truck, Sparkles, Gift } from 'lucide-react';
import { Reveal, SectionHeading } from '@/components/Reveal';
import { ProductCard } from '@/components/ProductCard';
import { fetchProducts, fetchCategories, fetchApprovedTestimonials, fetchFaqs } from '@/lib/services';
import { formatINR, isValidEmail } from '@/lib/utils';
import type { Category, Product, Testimonial } from '@/types';
import { supabase } from '@/lib/supabase';
import type { Faq } from './Faq';

const heroImage = 'https://images.pexels.com/photos/6312178/pexels-photo-6312178.jpeg?auto=compress&cs=tinysrgb&w=1600';
const storyImage = 'https://images.pexels.com/photos/32650609/pexels-photo-32650609.jpeg?auto=compress&cs=tinysrgb&w=1400';
const promoImage = 'https://images.pexels.com/photos/34473414/pexels-photo-34473414.jpeg?auto=compress&cs=tinysrgb&w=1600';

export function Home() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [p, c, t, f] = await Promise.all([
          fetchProducts({ sort: 'featured', limit: 12 }),
          fetchCategories(),
          fetchApprovedTestimonials(),
          fetchFaqs(),
        ]);
        setProducts(p);
        setCategories(c);
        setTestimonials(t);
        setFaqs(f);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const featured = products.filter((p) => p.featured).slice(0, 8);
  const bestsellers = products.slice(0, 4);

  return (
    <div>
      {/* Hero */}
      <section className="bg-ivory-dark">
        <div className="container-page grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:py-24">
          <div className="animate-fade-up">
            <p className="eyebrow mb-5">Custom Merchandise, Made in India</p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.1]">
              Make It Yours.
              <br />
              Make It <span className="italic text-bronze">Memorable.</span>
            </h1>
            <p className="mt-6 max-w-md text-[15px] leading-relaxed text-charcoal/70">
              Personalized tees, mugs, bottles and photo gifts — designed by you, crafted by us. Upload a photo, add
              your words, and we turn it into something worth keeping.
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <Link to="/shop" className="btn-primary">
                Shop Now <ArrowRight size={15} />
              </Link>
              <Link to="/customize" className="btn-outline">
                Customize Now
              </Link>
            </div>
          </div>
          <div className="relative animate-fade-in">
            <div className="aspect-[4/5] w-full overflow-hidden">
              <img src={heroImage} alt="Personalized ceramic mugs" className="h-full w-full object-cover" />
            </div>
            <div className="absolute -bottom-5 -left-5 hidden bg-charcoal px-6 py-5 text-ivory sm:block">
              <p className="font-serif text-2xl">5,000+</p>
              <p className="text-[11px] uppercase tracking-widest2 text-ivory/60">Designs printed</p>
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section className="border-y border-charcoal/10 bg-ivory">
        <div className="container-page grid grid-cols-2 gap-6 py-8 sm:grid-cols-4">
          {[
            { icon: Sparkles, label: 'Premium customization' },
            { icon: Truck, label: 'Delivery across India' },
            { icon: ShieldCheck, label: 'Secure UPI & COD' },
            { icon: Gift, label: 'Gift-ready packaging' },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-3 justify-center sm:justify-start">
              <Icon size={20} strokeWidth={1.4} className="text-bronze shrink-0" />
              <span className="text-[12px] uppercase tracking-widest2 text-charcoal/70">{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section className="container-page py-16 sm:py-20">
        <Reveal>
          <SectionHeading
            eyebrow="Browse"
            title="Featured Categories"
            action={
              <Link to="/categories" className="inline-flex items-center gap-2 text-[12px] uppercase tracking-widest2 text-charcoal hover:text-bronze transition-colors">
                All Categories <ArrowRight size={14} />
              </Link>
            }
          />
        </Reveal>
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
          {categories.slice(0, 6).map((cat, i) => (
            <Reveal key={cat.id} delay={i * 60}>
              <Link to={`/shop?category=${cat.slug}`} className="group relative block overflow-hidden bg-beige">
                <div className="aspect-[4/5] w-full">
                  {cat.image_url && (
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                  )}
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-charcoal/70 via-transparent to-transparent" />
                <div className="absolute bottom-0 left-0 p-5">
                  <h3 className="font-serif text-lg text-white">{cat.name}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] uppercase tracking-widest2 text-white/70">
                    Explore <ArrowRight size={12} />
                  </p>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Bestsellers */}
      <section className="bg-ivory-dark py-16 sm:py-20">
        <div className="container-page">
          <Reveal>
            <SectionHeading
              eyebrow="Most Loved"
              title="Bestsellers"
              action={
                <Link to="/shop" className="inline-flex items-center gap-2 text-[12px] uppercase tracking-widest2 text-charcoal hover:text-bronze transition-colors">
                  View All <ArrowRight size={14} />
                </Link>
              }
            />
          </Reveal>
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="aspect-[4/5] animate-pulse bg-beige" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {bestsellers.map((p, i) => (
                <Reveal key={p.id} delay={i * 60}>
                  <ProductCard product={p} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Promo — festival gifting */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <img src={promoImage} alt="" className="h-full w-full object-cover" loading="lazy" />
          <div className="absolute inset-0 bg-charcoal/60" />
        </div>
        <div className="container-page relative py-24 sm:py-32 text-center">
          <Reveal>
            <p className="eyebrow mb-4 text-bronze-light">Festival Collection</p>
            <h2 className="mx-auto max-w-2xl font-serif text-3xl sm:text-5xl font-medium leading-tight text-ivory">
              Gifts that carry a piece of home
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-ivory/70">
              From Diwali diyas to wedding keepsakes — our festive hampers, photo frames and customized sets are made
              for the seasons you celebrate.
            </p>
            <Link to="/shop?category=more-gifts" className="btn-gold mt-9">
              Explore the Collection <ArrowRight size={15} />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* Featured products grid */}
      <section className="container-page py-16 sm:py-20">
        <Reveal>
          <SectionHeading
            eyebrow="The Edit"
            title="Featured Products"
            action={
              <Link to="/shop" className="inline-flex items-center gap-2 text-[12px] uppercase tracking-widest2 text-charcoal hover:text-bronze transition-colors">
                Shop All <ArrowRight size={14} />
              </Link>
            }
          />
        </Reveal>
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {featured.map((p, i) => (
            <Reveal key={p.id} delay={i * 50}>
              <ProductCard product={p} />
            </Reveal>
          ))}
        </div>
      </section>

      {/* Brand story */}
      <section className="bg-ivory-dark">
        <div className="container-page grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16">
          <Reveal>
            <div className="aspect-[4/3] w-full overflow-hidden">
              <img src={storyImage} alt="Artisan printing workshop" loading="lazy" className="h-full w-full object-cover" />
            </div>
          </Reveal>
          <Reveal delay={100}>
            <p className="eyebrow mb-4">Our Craft</p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium leading-tight">
              Every memory deserves a place to live
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-charcoal/70">
              A photograph on a mug. A name on a bottle. A line of text on a tee that only your friends understand.
              Personalized products matter because they carry stories, not just things.
            </p>
            <p className="mt-4 text-[15px] leading-relaxed text-charcoal/70">
              At Abhishree Enterprises, every order is printed one at a time in our Bengaluru studio — checked,
              packed and shipped with the care a gift deserves.
            </p>
            <Link to="/about" className="btn-outline mt-8">
              Our Story
            </Link>
          </Reveal>
        </div>
      </section>

      {/* Testimonials — only genuine approved ones render */}
      {testimonials.length > 0 && (
        <section className="container-page py-16 sm:py-20">
          <Reveal>
            <SectionHeading eyebrow="Kind Words" title="What Customers Say" />
          </Reveal>
          <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
            {testimonials.slice(0, 3).map((t, i) => (
              <Reveal key={t.id} delay={i * 60}>
                <div className="h-full border border-charcoal/10 bg-white p-7">
                  <div className="mb-4 flex gap-1">
                    {Array.from({ length: 5 }).map((_, j) => (
                      <Star key={j} size={14} className={j < t.rating ? 'text-bronze' : 'text-charcoal/20'} fill={j < t.rating ? 'currentColor' : 'none'} />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-charcoal/70">"{t.content}"</p>
                  <p className="mt-5 text-[11px] uppercase tracking-widest2 text-charcoal/50">
                    {t.author_name}{t.location ? ` · ${t.location}` : ''}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="bg-ivory-dark py-16 sm:py-20">
        <div className="container-page max-w-3xl">
          <Reveal>
            <SectionHeading eyebrow="Questions" title="Frequently Asked" />
          </Reveal>
          <div className="divide-y divide-charcoal/10 border-y border-charcoal/10">
            {faqs.map((f, i) => (
              <FaqItem key={f.id} question={f.question} answer={f.answer} defaultOpen={i === 0} />
            ))}
          </div>
        </div>
      </section>

      <Newsletter />
    </div>
  );
}

function FaqItem({ question, answer, defaultOpen }: { question: string; answer: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 py-5 text-left"
      >
        <span className="font-serif text-base sm:text-lg">{question}</span>
        {open ? <Minus size={16} className="text-bronze shrink-0" /> : <Plus size={16} className="text-bronze shrink-0" />}
      </button>
      <div className={`grid transition-all duration-300 ${open ? 'grid-rows-[1fr] pb-5' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <p className="text-sm leading-relaxed text-charcoal/70">{answer}</p>
        </div>
      </div>
    </div>
  );
}

export function Newsletter() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'done'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function subscribe(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!isValidEmail(cleaned)) {
      setMessage('Please enter a valid email address.');
      return;
    }
    setStatus('submitting');
    setMessage(null);
    const { error } = await supabase.from('newsletter_subscribers').insert({ email: cleaned });
    if (error) {
      setStatus('idle');
      if (error.code === '23505') {
        setMessage('You are already on our newsletter list.');
      } else {
        setMessage('Could not subscribe right now. Please try again.');
      }
      return;
    }
    setStatus('done');
    setEmail('');
  }

  return (
    <section className="bg-charcoal">
      <div className="container-page py-16 sm:py-20 text-center">
        <Reveal>
          <p className="eyebrow mb-4 text-bronze-light">Stay in Touch</p>
          <h2 className="mx-auto max-w-xl font-serif text-3xl sm:text-4xl font-medium text-ivory">
            New designs, festive drops and offers — first for subscribers
          </h2>
          {status === 'done' ? (
            <p className="mt-8 text-sm text-ivory/70">Thank you — you are on the list.</p>
          ) : (
            <form onSubmit={subscribe} className="mx-auto mt-8 flex max-w-md gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Your email address"
                className="flex-1 border border-ivory/20 bg-transparent px-4 py-3 text-sm text-ivory placeholder:text-ivory/40 outline-none focus:border-bronze-light"
              />
              <button type="submit" disabled={status === 'submitting'} className="btn-gold px-6">
                {status === 'submitting' ? 'Saving...' : 'Subscribe'}
              </button>
            </form>
          )}
          {message && <p className="mt-3 text-xs text-bronze-light">{message}</p>}
          <p className="mt-6 text-xs text-ivory/40">
            Questions? WhatsApp us — we reply within a few hours. {formatINR(0) && ''}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
