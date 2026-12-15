/*
# Newsletter subscribers table

1. Purpose
   Stores homepage newsletter opt-ins so the business can email offers.

2. Security
   - RLS on. Anyone (anon included) may insert a valid email.
   - Explicit REVOKE ALL before granting INSERT to anon/authenticated so
     subscriber emails cannot be read or modified by clients.
   - Admins (public.is_admin()) may view/remove subscribers.
*/

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL CHECK (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can subscribe" ON newsletter_subscribers;
CREATE POLICY "Anyone can subscribe" ON newsletter_subscribers
FOR INSERT TO anon, authenticated
WITH CHECK (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

DROP POLICY IF EXISTS "Admin read newsletter" ON newsletter_subscribers;
CREATE POLICY "Admin read newsletter" ON newsletter_subscribers
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin delete newsletter" ON newsletter_subscribers;
CREATE POLICY "Admin delete newsletter" ON newsletter_subscribers
FOR DELETE TO authenticated USING (public.is_admin());

REVOKE ALL ON newsletter_subscribers FROM PUBLIC, anon, authenticated;
GRANT INSERT ON newsletter_subscribers TO anon, authenticated;
GRANT SELECT, DELETE ON newsletter_subscribers TO authenticated;
GRANT ALL ON newsletter_subscribers TO service_role;
