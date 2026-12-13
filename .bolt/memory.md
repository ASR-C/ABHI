# Project memory

## Product intent & audience

- ABHISHREE ENTERPRISES: Indian D2C personalized-gift/merchandise e-commerce platform (customization studio with image upload + custom text, live product preview).
- Indian consumers: INR, COD, UPI/cards, WhatsApp support, mobile-first. English-first, Hindi possible later.
- Built in phases (design system → catalogue → customization → DB/auth → cart/checkout → admin → payments → hardening); final deliverable must be exportable to GitHub/VS Code with full setup docs.

## Brand personality & voice

- Premium, editorial D2C brand feel; charcoal/ivory/bronze palette; warm, trustworthy tone.
- Honest commerce: no fake reviews/testimonials, no simulated payments, no placeholder features presented as complete.

## Visual design & UX direction

- Editorial homepage: hero, categories, bestsellers, festival promo, brand story, FAQ, newsletter; fully responsive.
- Catalogue with search, filters, sorting, related products, recently-viewed; Lucide icons; Tailwind.
- Mobile experience prioritized; accessible navigation; WhatsApp support button; festival-specific collections.
- SEO: friendly URLs, product metadata, Open Graph, image optimization, lazy loading (sitemap still pending).

## Decisions, constraints & rationale

- Vite + React + TypeScript + Tailwind; Supabase (PostgreSQL, Auth, Storage) with RLS on every table, ownership-scoped policies, admin-only catalog writes.
- Razorpay via server-side edge function (order creation + signature verification); dormant until keys are configured; online-payment orders recorded as "pending payment" until genuine verification — never mark paid without it. COD supported.
- Coupons seeded: WELCOME10, FIRSTGIFT100, FESTIVE15; shipping rules + 5% GST; Indian mobile/PIN validation.
- 5 migrations applied (schema, RLS, grants, storage bucket for design uploads, seed data with stable product slugs).
- Admin protected by server-side authorization (profiles/roles), not hidden UI.
- Order statuses: Pending → Confirmed → Processing → Customization in Progress → Ready to Ship → Shipped → Out for Delivery → Delivered; plus Cancelled, Refund Initiated, Refunded.
- No hardcoded credentials; secrets server-side; .env.example, README with setup, migrations and SQL policies provided; user configures keys in their own IDE.
- Reviews/testimonials only render after real approval in admin.

## Open questions & assumptions

- Razorpay keys pending user configuration; email notification service, WhatsApp integration, and shipping/tracking provider not yet integrated.
- Sitemap file still to be built; performance/security testing and deployment prep (phase 8) pending.
- Storefront is typecheck-passing and production build passing, but a portion was delivered incrementally due to size; remaining modules may need follow-up turns.
- Assume admin roles are assigned via documented SQL/profile update; user hasn't confirmed doing this yet.