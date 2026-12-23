-- FA-A.18 — audit history for agent_knowledge instructions and tone entries.
--
-- Why: before this migration every change to instructions or tone overwrote the previous
-- text without a trace. The panel editor built in FA-A.18 must let the user restore any
-- earlier version, so the database itself must record every change — from either panel.
--
-- What: an AFTER UPDATE trigger on agent_knowledge. When the body of an instructions or
-- tone entry changes (the only two kinds the panel edits), the trigger inserts one row into
-- audit_log carrying the old body, the new body, the entry id and kind, and who changed it.
-- record_id = OLD.id (uuid) so the history is queryable by entry id.
--
-- Design choices (tj, 2026-12-23):
--   - Reuse audit_log, not a separate table: audit_log is already the infrastructure for
--     this (email_templates uses it since FA-7.19). One table, one place to look.
--   - AFTER trigger so the INSERT into audit_log either commits with the UPDATE or rolls
--     back with it — the history row is never orphaned.
--   - Only instructions and tone: destination and guide entries are edited in the old panel
--     and their history is covered by FA-A.19; adding them here would be premature.
--   - Only when body changes: a title rename or active toggle does not add a history entry.
--   - SECURITY DEFINER: panel roles have no INSERT on audit_log (RLS on, no policy for
--     them). The function runs as its owner and has SET search_path = '' so it cannot be
--     hijacked by search_path injection. EXECUTE revoked from PUBLIC, anon, authenticated.
--   - changed_by = NEW.updated_by: both panels set updated_by before the UPDATE, so the
--     audit row carries the actual person — not auth.uid(), which is NULL under service_role.
--
-- RLS and grants on agent_knowledge are not changed.
-- No type regeneration needed: the audit_log schema does not change.

-- ────────────────────────────────────────────────────────
-- 1. Audit function
-- ────────────────────────────────────────────────────────
CREATE FUNCTION public.agent_knowledge_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Only instructions and tone are audited by this trigger.
  IF NEW.kind NOT IN ('instructions', 'tone') THEN
    RETURN NULL;
  END IF;

  -- No body change: nothing to record.
  IF NEW.body IS NOT DISTINCT FROM OLD.body THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.audit_log (table_name, operation, record_id, old_data, new_data, changed_by)
  VALUES (
    'agent_knowledge',
    'UPDATE',
    OLD.id,
    jsonb_build_object('id', OLD.id, 'kind', OLD.kind, 'title', OLD.title, 'body', OLD.body),
    jsonb_build_object('id', NEW.id, 'kind', NEW.kind, 'title', NEW.title, 'body', NEW.body),
    NEW.updated_by
  );

  RETURN NULL;
END;
$$;

-- ────────────────────────────────────────────────────────
-- 2. Trigger
-- ────────────────────────────────────────────────────────
CREATE TRIGGER agent_knowledge_audit
  AFTER UPDATE ON public.agent_knowledge
  FOR EACH ROW EXECUTE FUNCTION public.agent_knowledge_audit();

-- ────────────────────────────────────────────────────────
-- 3. Lock down the function — same pattern as email_templates_audit
-- ────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.agent_knowledge_audit() FROM PUBLIC, anon, authenticated;
