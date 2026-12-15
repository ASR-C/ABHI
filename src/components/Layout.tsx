import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Search,
  Heart,
  ShoppingBag,
  User,
  Menu,
  X,
  MessageCircle,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { useWishlist } from '@/lib/wishlist';

const announcements = [
  'Free shipping on orders above ₹999',
  'Make It Yours. Make It Memorable.',
  'Festive gifting collections now live',
  'COD & UPI accepted across India',
];

const navLinks = [
  { to: '/', label: 'Home' },
  { to: '/shop', label: 'Shop' },
  { to: '/customize', label: 'Customize Your Product' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact' },
];

export function AnnouncementBar() {
  return (
    <div className="bg-charcoal text-ivory overflow-hidden">
      <div className="flex w-[200%] animate-marquee">
        {[0, 1].map((half) => (
          <div key={half} className="flex w-1/2 shrink-0 justify-around py-2.5">
            {announcements.map((a, i) => (
              <span key={i} className="text-[11px] uppercase tracking-[0.2em] whitespace-nowrap px-8">
                {a}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Header() {
  const { user, isAdmin } = useAuth();
  const { cartCount } = useCart();
  const { productIds } = useWishlist();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchOpen(false);
    setMenuOpen(false);
    navigate(`/shop?q=${encodeURIComponent(query.trim())}`);
    setQuery('');
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-[12px] uppercase tracking-widest2 transition-colors duration-200 hover:text-bronze ${
      isActive ? 'text-bronze' : 'text-charcoal'
    }`;

  return (
    <header className="sticky top-0 z-50 bg-ivory/95 backdrop-blur border-b border-charcoal/10">
      <div className="container-page flex items-center justify-between gap-4 py-4">
        <button
          className="lg:hidden p-1.5 -ml-1.5 text-charcoal"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
        >
          <Menu size={20} strokeWidth={1.5} />
        </button>

        <Link to="/" className="flex flex-col items-start leading-none">
          <span className="font-serif text-lg sm:text-xl font-medium tracking-wide">ABHISHREE</span>
          <span className="text-[9px] uppercase tracking-[0.35em] text-bronze mt-1">Enterprises</span>
        </Link>

        <nav className="hidden lg:flex items-center gap-8">
          {navLinks.map((l) => (
            <NavLink key={l.to} to={l.to} className={linkClass} end={l.to === '/'}>
              {l.label}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-1 sm:gap-3">
          <button
            className="p-2 text-charcoal hover:text-bronze transition-colors"
            onClick={() => setSearchOpen((o) => !o)}
            aria-label="Search"
          >
            <Search size={19} strokeWidth={1.5} />
          </button>
          <Link
            to={user ? '/account' : '/login'}
            className="p-2 text-charcoal hover:text-bronze transition-colors"
            aria-label="Account"
          >
            <User size={19} strokeWidth={1.5} />
          </Link>
          <Link to="/wishlist" className="relative p-2 text-charcoal hover:text-bronze transition-colors" aria-label="Wishlist">
            <Heart size={19} strokeWidth={1.5} />
            {productIds.size > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-bronze text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center">
                {productIds.size}
              </span>
            )}
          </Link>
          <Link to="/cart" className="relative p-2 text-charcoal hover:text-bronze transition-colors" aria-label="Cart">
            <ShoppingBag size={19} strokeWidth={1.5} />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-bronze text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </Link>
        </div>
      </div>

      {searchOpen && (
        <div className="border-t border-charcoal/10 bg-ivory">
          <form onSubmit={submitSearch} className="container-page flex items-center gap-3 py-3">
            <Search size={16} className="text-charcoal/40 shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mugs, tees, gifts..."
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-charcoal/40"
            />
            <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">
              <X size={18} className="text-charcoal/60" />
            </button>
          </form>
        </div>
      )}

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-charcoal/50" onClick={() => setMenuOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-4/5 max-w-xs bg-ivory p-6 flex flex-col animate-fade-in">
            <div className="flex items-center justify-between mb-8">
              <span className="font-serif text-lg">ABHISHREE</span>
              <button onClick={() => setMenuOpen(false)} aria-label="Close menu">
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>
            <nav className="flex flex-col gap-1">
              {navLinks.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.to === '/'}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `py-3 border-b border-charcoal/10 text-sm uppercase tracking-widest2 flex items-center justify-between ${
                      isActive ? 'text-bronze' : 'text-charcoal'
                    }`
                  }
                >
                  {l.label}
                  <ChevronRight size={15} className="text-charcoal/30" />
                </NavLink>
              ))}
              <Link to="/categories" onClick={() => setMenuOpen(false)} className="py-3 border-b border-charcoal/10 text-sm uppercase tracking-widest2 flex items-center justify-between text-charcoal">
                Categories
                <ChevronRight size={15} className="text-charcoal/30" />
              </Link>
              {user && (
                <Link to="/orders" onClick={() => setMenuOpen(false)} className="py-3 border-b border-charcoal/10 text-sm uppercase tracking-widest2 flex items-center justify-between text-charcoal">
                  My Orders
                  <ChevronRight size={15} className="text-charcoal/30" />
                </Link>
              )}
              {isAdmin && (
                <Link to="/admin" onClick={() => setMenuOpen(false)} className="py-3 border-b border-charcoal/10 text-sm uppercase tracking-widest2 text-bronze flex items-center justify-between">
                  Admin Dashboard
                  <ChevronRight size={15} className="text-charcoal/30" />
                </Link>
              )}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}

export function WhatsAppButton() {
  return (
    <a
      href="https://wa.me/919876543210"
      target="_blank"
      rel="noopener noreferrer"
      className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-charcoal text-ivory shadow-lg transition-transform duration-200 hover:scale-105"
      aria-label="Chat with us on WhatsApp"
    >
      <MessageCircle size={22} strokeWidth={1.5} />
    </a>
  );
}

export function Footer() {
  return (
    <footer className="bg-charcoal text-ivory mt-24">
      <div className="container-page py-16 grid gap-12 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex flex-col leading-none mb-5">
            <span className="font-serif text-xl font-medium tracking-wide">ABHISHREE</span>
            <span className="text-[9px] uppercase tracking-[0.35em] text-bronze-light mt-1">Enterprises</span>
          </div>
          <p className="text-sm leading-relaxed text-ivory/60">
            Premium custom merchandise and personalized gifting, crafted in India. Turn your ideas and memories into
            keepsakes worth keeping.
          </p>
        </div>

        <div>
          <h4 className="text-[11px] uppercase tracking-widest2 text-bronze-light mb-5">Contact</h4>
          <ul className="space-y-3 text-sm text-ivory/70">
            <li>12, Commercial Street, Bengaluru 560001</li>
            <li>
              <a href="tel:+919876543210" className="hover:text-ivory transition-colors">+91 98765 43210</a>
            </li>
            <li>
              <a href="mailto:hello@abhishreeenterprises.in" className="hover:text-ivory transition-colors">
                hello@abhishreeenterprises.in
              </a>
            </li>
            <li>
              <a
                href="https://wa.me/919876543210"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-ivory transition-colors"
              >
                <MessageCircle size={14} /> WhatsApp Support
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-[11px] uppercase tracking-widest2 text-bronze-light mb-5">Shop</h4>
          <ul className="space-y-3 text-sm text-ivory/70">
            <li><Link to="/shop" className="hover:text-ivory transition-colors">All Products</Link></li>
            <li><Link to="/customize" className="hover:text-ivory transition-colors">Customize Your Product</Link></li>
            <li><Link to="/categories" className="hover:text-ivory transition-colors">Categories</Link></li>
            <li><Link to="/wishlist" className="hover:text-ivory transition-colors">Wishlist</Link></li>
            <li><Link to="/orders" className="hover:text-ivory transition-colors">Track Orders</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-[11px] uppercase tracking-widest2 text-bronze-light mb-5">Information</h4>
          <ul className="space-y-3 text-sm text-ivory/70">
            <li><Link to="/policies/shipping" className="hover:text-ivory transition-colors">Shipping Policy</Link></li>
            <li><Link to="/policies/returns" className="hover:text-ivory transition-colors">Returns &amp; Refunds</Link></li>
            <li><Link to="/policies/privacy" className="hover:text-ivory transition-colors">Privacy Policy</Link></li>
            <li><Link to="/policies/terms" className="hover:text-ivory transition-colors">Terms &amp; Conditions</Link></li>
            <li><Link to="/about" className="hover:text-ivory transition-colors">About Us</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-ivory/10">
        <div className="container-page py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-ivory/40">© {new Date().getFullYear()} Abhishree Enterprises. All rights reserved.</p>
          <p className="text-xs text-ivory/40">Secure payments via UPI, cards &amp; Cash on Delivery</p>
        </div>
      </div>
    </footer>
  );
}
