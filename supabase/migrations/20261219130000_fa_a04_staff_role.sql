-- FA-A.04 — the role `staff`: an account for the new panel (apps/admin) without its Numbers section.
--
-- Nothing starts letting `staff` in: every policy that reads profiles.role is a positive `= 'admin'`
-- check (16 of them, read on prod 2026-12-19), so for the database `staff` is the same as `angler`.
-- The role is granted by hand only; FA-1.93's column grants keep users from writing it.

ALTER TABLE public.profiles
  DROP CONSTRAINT profiles_role_check,
  ADD  CONSTRAINT profiles_role_check CHECK (role IN ('guide', 'angler', 'admin', 'staff'));

-- Redeeming an invite sets the role to `guide`. Only `admin` was refused, so a staff account that
-- opened an invite would have lost the panel. The one change against 20261113000000 is the v_role line;
-- CREATE OR REPLACE keeps the owner, the grants (service_role only) and the comment.
CREATE OR REPLACE FUNCTION public.redeem_guide_invite(
  p_token_hash text,
  p_user_id    uuid,
  p_user_email text
) RETURNS TABLE (outcome text, bound_guide_id uuid)
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = ''
AS $$
DECLARE
  v_inv        public.guide_invites%ROWTYPE;
  v_reason     text;
  v_role       text;
  v_guide_user uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'redeem_guide_invite: user id is required' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_inv FROM public.guide_invites i WHERE i.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT g.user_id INTO v_guide_user FROM public.guides g WHERE g.id = v_inv.guide_id FOR UPDATE;
  SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = p_user_id;

  v_reason := CASE
    WHEN v_inv.revoked_at  IS NOT NULL THEN 'revoked'
    WHEN v_inv.redeemed_at IS NOT NULL THEN 'used'
    WHEN v_inv.expires_at <= now()     THEN 'expired'
    WHEN p_user_email IS NULL OR lower(btrim(p_user_email)) <> v_inv.email THEN 'email_mismatch'
    WHEN v_role IN ('admin', 'staff')  THEN 'account_is_admin'
    WHEN EXISTS (SELECT 1 FROM public.guides g WHERE g.user_id = p_user_id) THEN 'account_already_linked'
    WHEN v_guide_user IS NOT NULL      THEN 'guide_already_linked'
    ELSE NULL
  END;

  IF v_reason IS NOT NULL THEN
    INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
    VALUES ('guide_invites', 'REDEEM_REFUSED', v_inv.id,
            jsonb_build_object('guide_id', v_inv.guide_id, 'reason', v_reason), p_user_id);
    RETURN QUERY SELECT v_reason, NULL::uuid;
    RETURN;
  END IF;

  UPDATE public.guide_invites i
     SET redeemed_at = now(), redeemed_by = p_user_id
   WHERE i.id = v_inv.id;

  UPDATE public.guides g
     SET user_id = p_user_id, is_beta_listing = false
   WHERE g.id = v_inv.guide_id;

  INSERT INTO public.profiles (id, role)
  VALUES (p_user_id, 'guide')
  ON CONFLICT (id) DO UPDATE SET role = 'guide';

  INSERT INTO public.audit_log (table_name, operation, record_id, new_data, changed_by)
  VALUES ('guide_invites', 'REDEEM', v_inv.id,
          jsonb_build_object('guide_id', v_inv.guide_id), p_user_id);

  RETURN QUERY SELECT 'redeemed'::text, v_inv.guide_id;
END;
$$;
