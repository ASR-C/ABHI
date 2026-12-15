/*
# Storage bucket + policies for customer design uploads

1. Purpose
   Private "design-uploads" bucket holding customer artwork/photos used for
   product customization. Customers may upload files up to 10 MB of type
   image/jpeg, png, webp or gif into their own {uid}/ folder and generate
   short-lived signed URLs for preview. Admins can also read/manage uploads
   to produce customized orders.

2. Security
   - Bucket set private (public = false); anonymous read is disabled.
   - Path prefix enforced: uploads must land under {uid}/ folder.
   - Read and delete allowed only for the owning user or an admin (public.is_admin()).
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('design-uploads', 'design-uploads', false, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif'];

DROP POLICY IF EXISTS "Anyone can view design uploads" ON storage.objects;
DROP POLICY IF EXISTS "Users and admins view design uploads" ON storage.objects;
CREATE POLICY "Users and admins view design uploads"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'design-uploads'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.is_admin()
  )
);

DROP POLICY IF EXISTS "Users upload own design folder" ON storage.objects;
CREATE POLICY "Users upload own design folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'design-uploads'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Users and admins delete design uploads" ON storage.objects;
CREATE POLICY "Users and admins delete design uploads"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'design-uploads'
  AND (
    public.is_admin()
    OR (
      (storage.foldername(name))[1] = auth.uid()::text
      AND NOT EXISTS (
        SELECT 1
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.user_id = auth.uid()
          AND o.status <> 'Cancelled'
          AND (
            oi.customization_image_url = name
            OR (oi.customization->'imagePaths') ? name
          )
      )
    )
  )
);
