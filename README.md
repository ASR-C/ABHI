# Abhishree Enterprises — E-Commerce Platform

Premium custom merchandise & personalized gifting store. React + TypeScript + Tailwind CSS + Supabase.

## Features

- Storefront: homepage, category browsing, search, filters, sorting, product galleries
- Customization studio: image upload (JPG/PNG/WEBP/GIF up to 10 MB), custom text with font/alignment, variant selection, live product preview — saved with the cart and order
- Cart & checkout: coupons, shipping (free above ₹999), 5% GST, UPI/card (Razorpay-ready) and Cash on Delivery
- Customer accounts: email/password auth, profiles, saved addresses, order history, wishlist, self-cancel of pending orders
- Order management: 11 statuses from Pending to Refunded, tracking numbers
- Admin dashboard (server-side authorized via `profiles.is_admin` + RLS): products/variants/images, orders & statuses, coupons, review & testimonial moderation, revenue summary from verified payments
- SEO: per-page titles/descriptions, JSON-LD, robots.txt

## Local Development

```bash
npm install
cp .env.example .env   # fill in your project's values
npm run dev
```

## Environment Variables

| Variable | Used in | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | frontend | Supabase project URL (public) |
| `VITE_SUPABASE_ANON_KEY` | frontend | Supabase anon key (public) |
| `RAZORPAY_KEY_ID` | edge function | Razorpay key id — set as an edge function secret, never in frontend |
| `RAZORPAY_KEY_SECRET` | edge function | Razorpay key secret — set as an edge function secret |
| `RAZORPAY_WEBHOOK_SECRET` | edge function | Razorpay webhook secret — set as an edge function secret for `razorpay-webhook` |

The Supabase edge function runtime also provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` automatically.

## Database Setup

All schema, RLS policies and seed data live in versioned migrations under `supabase/migrations/`. Applying them in order to a fresh Supabase project recreates the full database:

1. `create_commerce_schema` — tables, indexes, RLS, triggers, grants
2. `create_design_uploads_bucket` — storage bucket + upload policies
3. `seed_catalog` — categories, products, variants, coupons, FAQs
4. `seed_product_images` — product gallery images
5. `create_newsletter_subscribers` — newsletter opt-ins

## Making Yourself Admin

1. Sign up through the website to create your account.
2. Run in the Supabase SQL editor:
   ```sql
   UPDATE public.profiles SET is_admin = true WHERE email = 'you@example.com';
   ```
3. Sign out and back in — the Admin Dashboard appears in the menu.

## Razorpay Activation

1. Add your Razorpay secrets as Supabase Edge Function secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
2. Deploy both `razorpay` and `razorpay-webhook` edge functions.
3. Point your Razorpay Dashboard webhook (for `payment.captured`, `order.paid`, and `payment.failed`) to `https://<your-project>.supabase.co/functions/v1/razorpay-webhook`.
4. Checkout flow: the frontend creates a server-side order via `create_order()`, calls `razorpay/create`, opens Razorpay Checkout, then posts the payment IDs + signature to `razorpay/verify`, which checks the HMAC-SHA256 signature and confirms capture status (`captured`), currency (`INR`), and amount with Razorpay's server API before marking the order paid. Unpaid Razorpay reservations expire automatically after 15 minutes and restore stock once.

Until the keys are set, the store accepts Cash on Delivery and records UPI/card orders as pending payment.

## Deployment

Any static host works for the frontend (Vercel, Netlify, Cloudflare Pages):

```bash
npm run build   # outputs to dist/
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` on the host. The edge functions run on Supabase.

SPA fallback rewrites and baseline security headers are preconfigured in [vercel.json](vercel.json) (Vercel) and [public/_redirects](public/_redirects) (Netlify / Cloudflare Pages). Update [public/sitemap.xml](public/sitemap.xml) when adding static routes or launching on a new domain.

### Production Operations

- **Unpaid reservation expiry**: Schedule a periodic `pg_cron` job (or scheduled Edge Function) in Supabase to expire stale unpaid online payment reservations and restore reserved stock cleanly.
- **Database backups**: Enable automated Supabase daily backups and Point-in-Time Recovery (PITR) before accepting live orders.
- **Error monitoring**: Wire an error tracking SDK (such as Sentry) into `src/components/ErrorBoundary.tsx` and critical async handlers before production launch.

## Project Structure

```
src/
  components/   shared UI (layout, product card, animations)
  lib/          supabase client, auth/cart/wishlist contexts, services, utils
  pages/        routes (home, shop, product, customize, cart, checkout, admin, ...)
supabase/
  functions/    razorpay edge function
  migrations/   database migrations (SQL)
```

## Support Channels

WhatsApp and phone: +91 98765 43210 · hello@abhishreeenterprises.in
