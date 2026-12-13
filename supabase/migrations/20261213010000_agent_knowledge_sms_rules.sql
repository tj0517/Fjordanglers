-- FA-S.01 (tj 2026-12-13): the Closer's SMS rules block lives in agent_knowledge as its own kind,
-- edited in /admin/knowledge and applied on the next turn with no deploy (option 1).
--
-- 'sms_rules' is global like instructions and tone (no country, no guide), at most one active.
-- The e-mail agent's loader never puts it into its prompt (src/lib/ai/knowledge.ts returns it
-- in its own field). The seed row is a PLACEHOLDER draft for tj to rewrite.

ALTER TABLE public.agent_knowledge DROP CONSTRAINT agent_knowledge_kind_check;
ALTER TABLE public.agent_knowledge ADD CONSTRAINT agent_knowledge_kind_check
  CHECK (kind IN ('instructions', 'tone', 'destination', 'guide', 'sms_rules'));

ALTER TABLE public.agent_knowledge DROP CONSTRAINT agent_knowledge_global_shape;
ALTER TABLE public.agent_knowledge ADD CONSTRAINT agent_knowledge_global_shape
  CHECK (kind NOT IN ('instructions', 'tone', 'sms_rules') OR (country IS NULL AND guide_id IS NULL));

CREATE UNIQUE INDEX agent_knowledge_one_active_sms_rules
  ON public.agent_knowledge (kind)
  WHERE kind = 'sms_rules' AND active;

INSERT INTO public.agent_knowledge (kind, country, guide_id, title, body, active)
VALUES (
  'sms_rules', NULL, NULL,
  'SMS rules (Closer) — PLACEHOLDER, tj to rewrite',
  $sms$=== SMS RULES ===
- Answer the client's question first, if the Destination entry answers it. If it does not, hand over (outside_knowledge); never guess.
- Use only facts from the Destination entry and the thread. Never estimate, convert currency or fill a gap from general knowledge.
- Never ask for what the form or the thread already gave (party size, dates, species, level).
- The client's region and style are what the client wrote. The trip page is only a hint.
- Guides: you may name the guide and the area they fish, if the Destination entry names them. Never say or imply a guide or a date is free or available; checking that is a person's job.
- Prices only from the Destination entry, with their unit (per day or per trip, for how many anglers). Call them approximate where the entry does. Never call a price the lowest.
- Queenstown (New Zealand): we have no guide with daily pick-up there. A client with a car can fish in Southland (meet the guide in Lumsden): ask whether they will have a car.
- A place far from every area the Destination entry covers: say our team will check what our guides can offer there. No price, no other region.
- The client addresses a guide by name: say kindly they have reached FjordAnglers, an intermediary; the guides are independent and run their own trips.
- Never: the word "commission", tips, insurance, other companies, surnames, payment or deposit links, payment terms.
- Fly fishing only. English only.
$sms$,
  true
);
