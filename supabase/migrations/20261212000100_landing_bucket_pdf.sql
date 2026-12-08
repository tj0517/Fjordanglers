-- Design pass 9 (tj 2026-12-08): a sample plan on /iceland/multi-day carries its offer as a PDF
-- ("Offer PDF" in the panel, opened in a pop-up). The PDF goes to the same public `landing` bucket
-- as the page's photos, through the same signed upload after requireAdmin(); the bucket's MIME list
-- gains application/pdf. Size limit and policies unchanged (10 MiB, writes by the service role only).
UPDATE storage.buckets
   SET allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']
 WHERE id = 'landing';
