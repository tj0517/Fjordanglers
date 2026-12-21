-- FA-A.16 (tj 2026-12-21, scope widened): close the write hole in the public bucket `guide-photos`.
--
-- Read on prod 2026-12-21 (pg_policies): three permissive policies let ANY signed-in account — an
-- angler included — put objects into `guide-photos` or overwrite any object there:
--   "Authenticated users upload guide photos"  INSERT  public         bucket + auth.role() = 'authenticated'
--   "guide-photos authenticated upload"        INSERT  authenticated  bucket only
--   "guide-photos authenticated update"        UPDATE  authenticated  bucket only
--
-- Who still writes there after this migration:
--   * the old panel (/admin, admin session, browser uploads): "Admin uploads/updates/deletes guide photos"
--     (role admin) stay;
--   * the new panel's card: a signed upload URL made server-side by the service role after
--     requireStaff() (FA-A.16), not a session policy;
--   * the photo move to per-guide folders (migrateGuidePhotosToFolder): service role.
-- The guide app does not upload to this bucket (grep 2026-12-21: no upload in app/dashboard,
-- app/guide-intake, components/dashboard). Reads stay public; the owner-scoped update/delete policies
-- stay (with no insert, an angler or guide can no longer own an object here).

drop policy if exists "Authenticated users upload guide photos" on storage.objects;
drop policy if exists "guide-photos authenticated upload" on storage.objects;
drop policy if exists "guide-photos authenticated update" on storage.objects;
