import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { WishlistProvider } from '@/lib/wishlist';
import { supabaseConfigError } from '@/lib/supabase';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AnnouncementBar, Header, Footer, WhatsAppButton } from '@/components/Layout';
import { Home } from '@/pages/Home';
import { Shop } from '@/pages/Shop';
import { ProductDetail } from '@/pages/ProductDetail';
import { Customize } from '@/pages/Customize';
import { Cart } from '@/pages/Cart';
import { Checkout } from '@/pages/Checkout';
import { OrderConfirmation } from '@/pages/OrderConfirmation';
import { Login, Signup, ForgotPassword, ResetPassword } from '@/pages/Auth';
import { Account, WishlistPage } from '@/pages/Account';
import { Categories, CustomizeHub } from '@/pages/Categories';
import { About, Contact, PolicyPage } from '@/pages/Static';
import { Admin } from '@/pages/Admin';

const META: Record<string, { title: string; description: string }> = {
  '/': { title: 'Abhishree Enterprises — Custom Merchandise & Personalized Gifts', description: 'Personalized t-shirts, mugs, bottles and photo gifts. Upload your design, preview it live, and order with COD or UPI across India.' },
  '/shop': { title: 'Shop All — Abhishree Enterprises', description: 'Browse customized clothing, mugs, bottles, photo gifts and accessories with live preview customization.' },
  '/categories': { title: 'Categories — Abhishree Enterprises', description: 'Explore custom clothing, personalized mugs, bottles, photo gifts and curated hampers.' },
  '/customize': { title: 'Customize Your Product — Abhishree Enterprises', description: 'Upload photos, add names and messages, and preview your personalized product before ordering.' },
  '/cart': { title: 'Your Cart — Abhishree Enterprises', description: 'Review your customized and standard items before checkout.' },
  '/checkout': { title: 'Checkout — Abhishree Enterprises', description: 'Complete your order with Cash on Delivery or online payment.' },
  '/login': { title: 'Sign In — Abhishree Enterprises', description: 'Sign in to view your orders, wishlist and saved addresses.' },
  '/signup': { title: 'Create Account — Abhishree Enterprises', description: 'Create your Abhishree Enterprises customer account.' },
  '/forgot-password': { title: 'Forgot Password — Abhishree Enterprises', description: 'Reset your Abhishree Enterprises account password.' },
  '/reset-password': { title: 'Set New Password — Abhishree Enterprises', description: 'Update your Abhishree Enterprises account password.' },
  '/account': { title: 'My Account — Abhishree Enterprises', description: 'Manage your profile, saved addresses, wishlist and order history.' },
  '/orders': { title: 'My Orders — Abhishree Enterprises', description: 'Track your personalized merchandise orders.' },
  '/wishlist': { title: 'Your Wishlist — Abhishree Enterprises', description: 'Products saved for later on Abhishree Enterprises.' },
  '/about': { title: 'About Us — Abhishree Enterprises', description: 'A Bengaluru custom merchandise studio printing memories on products worth keeping.' },
  '/contact': { title: 'Contact — Abhishree Enterprises', description: 'Call, WhatsApp or email us for orders, bulk merchandise and corporate gifting.' },
  '/policies/shipping': { title: 'Shipping Policy — Abhishree Enterprises', description: 'Dispatch timelines and shipping charges across India.' },
  '/policies/returns': { title: 'Returns & Refunds — Abhishree Enterprises', description: 'Return and refund guidelines for standard and customized products.' },
  '/policies/privacy': { title: 'Privacy Policy — Abhishree Enterprises', description: 'How Abhishree Enterprises collects and protects customer information and uploaded designs.' },
  '/policies/terms': { title: 'Terms & Conditions — Abhishree Enterprises', description: 'Terms of service for Abhishree Enterprises custom merchandise orders.' },
};

function setMeta(title: string, description: string) {
  document.title = title;
  let tag = document.querySelector('meta[name="description"]');
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('name', 'description');
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', description);
}

function SeoManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    const meta = META[pathname];
    if (meta) setMeta(meta.title, meta.description);
  }, [pathname]);
  return null;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Shell() {
  return (
    <div className="flex min-h-screen flex-col">
      <AnnouncementBar />
      <Header />
      <SeoManager />
      <ScrollToTop />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/product/:slug" element={<ProductDetail />} />
          <Route path="/customize" element={<CustomizeHub />} />
          <Route path="/customize/:slug" element={<Customize />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/order-confirmation/:orderNumber" element={<OrderConfirmation />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/account" element={<Account />} />
          <Route path="/orders" element={<Account />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/policies/shipping" element={<PolicyPage slug="shipping" />} />
          <Route path="/policies/returns" element={<PolicyPage slug="returns" />} />
          <Route path="/policies/privacy" element={<PolicyPage slug="privacy" />} />
          <Route path="/policies/terms" element={<PolicyPage slug="terms" />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={
            <div className="container-page py-24 text-center">
              <h1 className="font-serif text-3xl">Page not found</h1>
              <Link to="/" className="btn-primary mt-8">Back to Home</Link>
            </div>
          } />
        </Routes>
      </main>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}

export default function App() {
  if (supabaseConfigError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 text-center text-charcoal">
        <p className="eyebrow mb-3">Configuration Required</p>
        <h1 className="font-serif text-3xl font-medium">Storefront is not configured</h1>
        <p className="mt-3 max-w-md text-sm text-charcoal/70">{supabaseConfigError}</p>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <BrowserRouter>
              <Shell />
            </BrowserRouter>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
