/*
# Newsletter subscribers table

1. Purpose
   Stores homepage newsletter opt-ins so the business can email offers.

2. Security
   - RLS on. Anyone (anon included) may insert their own email.
   - No reads through the Data API; service role manages via grants.
   - Grant: anon+authenticated INSERT only.
*/

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can subscribe" ON newsletter_subscribers;
CREATE POLICY "Anyone can subscribe" ON newsletter_subscribers
FOR INSERT TO anon, authenticated WITH CHECK (true);

GRANT INSERT ON newsletter_subscribers TO anon, authenticated;
GRANT ALL ON newsletter_subscribers TO service_role;
