/*
# Storage bucket + policies for customer design uploads

1. Purpose
   Public "design-uploads" bucket holding customer artwork/photos used for
   product customization. Customers may upload files up to 10 MB of type
   image/jpeg, png, webp or gif, into their own user folder. Anyone (incl.
   anon preview) can read uploaded designs by URL so customization previews
   work pre-signin; only the owner can upload into their folder.

2. Security
   - Bucket set public for read via getPublicUrl previews.
   - Path prefix enforced: uploads must land under {uid}/ folder.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('design-uploads', 'design-uploads', true, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif'];

DROP POLICY IF EXISTS "Anyone can view design uploads" ON storage.objects;
CREATE POLICY "Anyone can view design uploads"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'design-uploads');

DROP POLICY IF EXISTS "Users upload own design folder" ON storage.objects;
CREATE POLICY "Users upload own design folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'design-uploads' AND (storage.foldername(name))[1] = auth.uid()::text);
