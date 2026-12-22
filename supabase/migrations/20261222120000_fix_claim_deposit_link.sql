-- FA fix/card-offer-link-race
-- Atomic compare-and-set for the deposit payment link on an inquiry.
--
-- Two concurrent Create Link calls would both win the PostgREST-based
-- optimistic lock (UPDATE … .is('deposit_payment_link_id', null)) because
-- PostgREST does not apply horizontal filters on PATCH when the client
-- builds the WHERE clause via the JS .is() helper under certain versions.
-- Moving the check inside a PL/pgSQL function guarantees the IS NULL
-- condition is evaluated after the row lock is held, serialising concurrent
-- callers correctly.
--
-- Returns one row:
--   won        true  → the caller claimed the slot; proceed to emit events
--   won        false → another caller won; active_url holds their link URL
--   active_url the URL to return to the person (winner's or the new one)

CREATE OR REPLACE FUNCTION claim_inquiry_deposit_link(
  p_inquiry_id uuid,
  p_link_id    text,
  p_link_url   text,
  p_previous   text DEFAULT NULL   -- NULL = expect no existing link
)
RETURNS TABLE(won boolean, active_url text)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_rows integer;
  v_url  text;
BEGIN
  UPDATE inquiries
  SET deposit_payment_link_id  = p_link_id,
      deposit_payment_link_url = p_link_url
  WHERE id = p_inquiry_id
    AND CASE
          WHEN p_previous IS NULL THEN deposit_payment_link_id IS NULL
          ELSE deposit_payment_link_id = p_previous
        END;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    RETURN QUERY SELECT TRUE, p_link_url;
  ELSE
    SELECT i.deposit_payment_link_url INTO v_url
    FROM inquiries i WHERE i.id = p_inquiry_id;
    RETURN QUERY SELECT FALSE, v_url;
  END IF;
END;
$$;
