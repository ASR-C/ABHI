/*
# Newsletter subscribers table

1. Purpose
   Stores homepage newsletter opt-ins so the business can email offers.

2. Security
   - RLS on. Anyone (anon included) may insert a valid email.
   - Emails normalized to lowercase + trimmed to enforce case-insensitive uniqueness.
   - Explicit REVOKE ALL before granting INSERT to anon/authenticated so
     subscriber emails cannot be read or modified by clients.
   - Admins (public.is_admin()) may view/remove subscribers.
*/

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL CHECK (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_email_lower
  ON newsletter_subscribers (lower(email));

CREATE OR REPLACE FUNCTION public.normalize_newsletter_email()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.email := lower(trim(NEW.email));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS newsletter_normalize_email ON public.newsletter_subscribers;
CREATE TRIGGER newsletter_normalize_email
BEFORE INSERT OR UPDATE ON public.newsletter_subscribers
FOR EACH ROW EXECUTE FUNCTION public.normalize_newsletter_email();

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
REVOKE ALL ON FUNCTION public.normalize_newsletter_email() FROM PUBLIC, anon, authenticated;
GRANT INSERT ON newsletter_subscribers TO anon, authenticated;
GRANT SELECT, DELETE ON newsletter_subscribers TO authenticated;
GRANT ALL ON newsletter_subscribers TO service_role;
