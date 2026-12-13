import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { WishlistProvider } from '@/lib/wishlist';
import { AnnouncementBar, Header, Footer, WhatsAppButton } from '@/components/Layout';
import { Home } from '@/pages/Home';
import { Shop } from '@/pages/Shop';
import { ProductDetail } from '@/pages/ProductDetail';
import { Customize } from '@/pages/Customize';
import { Cart } from '@/pages/Cart';
import { Checkout } from '@/pages/Checkout';
import { OrderConfirmation } from '@/pages/OrderConfirmation';
import { Login, Signup, ForgotPassword } from '@/pages/Auth';
import { Account, WishlistPage } from '@/pages/Account';
import { Categories, CustomizeHub } from '@/pages/Categories';
import { About, Contact, PolicyPage } from '@/pages/Static';
import { Admin } from '@/pages/Admin';

const META: Record<string, { title: string; description: string }> = {
  '/': { title: 'Abhishree Enterprises — Custom Merchandise & Personalized Gifts', description: 'Personalized t-shirts, mugs, bottles and photo gifts. Upload your design, preview it live, and order with COD or UPI across India.' },
  '/shop': { title: 'Shop All — Abhishree Enterprises', description: 'Browse customized clothing, mugs, bottles, photo gifts and accessories with live preview customization.' },
  '/customize': { title: 'Customize Your Product — Abhishree Enterprises', description: 'Upload photos, add names and messages, and preview your personalized product before ordering.' },
  '/about': { title: 'About Us — Abhishree Enterprises', description: 'A Bengaluru custom merchandise studio printing memories on products worth keeping.' },
  '/contact': { title: 'Contact — Abhishree Enterprises', description: 'Call, WhatsApp or email us for orders, bulk merchandise and corporate gifting.' },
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
              <a href="/" className="btn-primary mt-8">Back to Home</a>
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
  return (
    <AuthProvider>
      <CartProvider>
        <WishlistProvider>
          <BrowserRouter>
            <Shell />
          </BrowserRouter>
        </WishlistProvider>
      </CartProvider>
    </AuthProvider>
  );
}
