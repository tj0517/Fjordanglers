# Data model

Three sections: what exists now (so you do not trust the types file), what we are
moving to, and the mapping between them. Column-level detail for the current state is in
`docs/audit/rebuild-audit-db-aug-2026.md`; do not duplicate it here — read it.

**Rule 2 of CLAUDE.md applies to this file too:** before touching a table, query its
actual columns (`information_schema.columns`) — the dashboard has been used to add
columns that appear in no migration and no types file.

## 1. Current state (Sep 2026, after FA-1.01 baseline + FA-1.06)

Authoritative source: `supabase/migrations/20260904165037_baseline_prod.sql` and the
types generated from it (`supabase gen types typescript --local`). Since FA-1.06 the
types file is exactly the generator's output and every `.from('…')` in `src` names a
table that exists in `public`.

### Live spine
`guides` → `experience_pages` (+ `experience_page_options`) → `inquiries` →
`lead_messages`, `unmatched_messages`. Plus `profiles` (role only: `guide`, `angler`, `admin`, `staff` — FA-A.04), `guide_photos`,
`reviews`, `guide_intake_forms`, `guide_intake_responses`, back-office
`ad_campaigns`, `ad_campaign_defs`, `fixed_costs`, `manual_cost_entries`, `finance_settings`.

### Formerly ghost, now in the baseline and in the types
`inquiry_trip_details`, `guide_unavailable_dates`, and the `inquiries` columns that used to
be undeclared (`assigned_guide_id`, `assigned_at`, `guide_acceptance`, `guide_offer_eta`,
`deal_currency`, `angler_phone`, the `offer_*` / `internal_*` / agent columns). The
`as any` casts that hid them were removed in FA-1.06 where the real types compile; the
remaining casts (9 files) cover `Json` columns and nullable columns, not missing tables.
`inquiries.source` / `utm` are **not** in the baseline — FA-0.05 adds them by migration
`20260904210532_inquiries_source_utm.sql` (`source text` with `CHECK (source IS NULL OR
source IN ('web_form','manual','email','whatsapp'))`, `utm jsonb`), written by the single
insert path `packages/core/src/inquiries/create.ts`. Historical rows keep `source = NULL`.
`guides.lead_id` is **not** in the baseline either (the audit listed it; production does not
have it).

### Dropped in FA-1.02 — schema `archive` (all 10 tables + schema)
All 10 tables dropped by migration `20260917100000_drop_marketplace_leftovers.sql`.
Tables with data were exported to `docs/archive/2026-09-17-archive/` before dropping:
`experiences` (22 rows), `experience_images` (134), `experience_accommodations` (1),
`guide_accommodations` (2). Empty tables (`booking_messages`, `bookings`, `payments`,
`experience_availability_config`, `experience_blocked_dates`, `leads`) dropped without export.
Side-effects of `DROP TABLE archive.experiences CASCADE`:
  - FK `experience_pages_trip_id_fkey` removed (was `ON DELETE SET NULL`; CASCADE removes
    the constraint itself, not the referencing rows — existing `trip_id` values in
    `experience_pages` become orphaned UUIDs, all confirmed inert: 0 unmatched inquiries).
  - Trigger `audit_experiences` auto-dropped with the table.
`inquiries.trip_id` still holds orphaned UUIDs from the dropped `archive.experiences`;
stage 4 will map `trip_id → experience_pages.trip_id` or drop the column.

### Dropped in FA-1.02 — dead `public` tables (all 0 rows)
`expedition_private`, `media`, `media_links`, `inquiry_todos`, `guide_availability`,
`guide_intake_submissions`. Zero rows confirmed on prod; zero code references.
Enums also dropped: `booking_status`, `payment_status`, `trip_inquiry_status`
(no remaining columns use them after the table drops).

### Dropped in FA-1.12 — legacy `offers` + enum `offer_state`
14-row marketplace `offers` table (all `draft`/`sent`, 0 payments) exported to
`docs/archive/2026-09-17-offers-legacy.json` (commit `fc5d8482`), then dropped.
Enum `offer_state` dropped alongside (was used only by `offers.status`).
New `offers` + `offer_options` tables replace them per §3b (FA-1.12 migration
`20260917104506_add_offers.sql`). `inquiry_messages` replaced by `messages`
(`20260917104503_add_messages.sql`); 75 rows migrated to `messages`.

**RLS note (messages, offers, offer_options):** RLS is intentionally narrower than
`inquiries`. No angler or guide policies — all access goes through server actions
with `requireAdmin()` / `requireToken()` / `requireGuide()` which use service_role.
`anon` is explicitly REVOKEd. Rationale: the thread contains messages to both
counterparts; a counterpart-scoped policy would risk leaking mistagged messages.
Decision: tj 2026-09-17. To revisit when building the client or guide portal.

### Added in FA-1.22 — `agent_knowledge` (agent knowledge base)
Migration `20261005000000_add_agent_knowledge.sql`. One row = one knowledge entry the
draft-reply agent can load. Replaces `docs/knowledge/*.md`, which FA-1.23 deletes:
editing in the panel instead of git + deploy, and one source of truth (tj, 2026-09-22).

```
agent_knowledge (id, kind, country, guide_id, title, body, active,
                 updated_by → auth.users, created_at, updated_at)
```

`kind ∈ instructions | tone | destination | guide` (CHECK, not an enum). The database
guarantees an entry is loadable rather than trusting the writer:

| Rule | Enforced by |
|---|---|
| `country` only from `COUNTRIES` (`packages/db/src/shared/countries.ts`), full names | `agent_knowledge_country_check` |
| `destination` ⇒ has `country`, no `guide_id` | `agent_knowledge_destination_shape` |
| `guide` ⇒ has `guide_id`, no `country` | `agent_knowledge_guide_shape` |
| `instructions`/`tone` ⇒ neither | `agent_knowledge_global_shape` |
| at most one **active** `instructions` entry | partial unique index `agent_knowledge_one_active_instructions` |
| `title`/`body` not blank | `agent_knowledge_title_not_blank`, `…_body_not_blank` |
| `updated_at` on every UPDATE | trigger on `public.set_updated_at()` |

The guide is referenced by `guide_id`, not by surname — the old file format matched
`guides.full_name` case-insensitively, so a typo silently dropped the entry.
`guide_id` is `ON DELETE RESTRICT`: there is no change history (O-22, only
`updated_by`/`updated_at`), so a cascade would destroy hand-typed rate notes for good.
Guide rates are prose inside `body`; structured fields wait for stage 4 (O-21).

**RLS:** admin only — one `FOR ALL TO authenticated` policy gated on
`profiles.role = 'admin'`, the baseline pattern. No policy for anon, guides or anglers,
plus `REVOKE ALL … FROM anon` because the baseline's `ALTER DEFAULT PRIVILEGES` grants
anon `ALL` on every new `public` table. No policy for `service_role` either — it has
`rolbypassrls`, so `GRANT ALL … TO service_role` is what actually opens the table to the
FA-1.23 loader. A sync test (`src/lib/__tests__/agentKnowledgeCountries.test.ts`) keeps
the country list in the CHECK equal to `COUNTRIES`.

### Added in FA-1.50 — offer-centric schema (live, transitional until stage 4)
Migration `20261007000000_experience_offer_centric_expand.sql`. An offer page can now have
several guides, a "days × anglers" price table, a fixed or custom mode and the content of
the new template. Fully additive: `experience_pages.guide_id`, `price_from`, `boat_*`,
`rod_setup` and the rest keep working and are dropped in stage 4 (CONTRACT, together with
the rename to `experiences`). Design and decisions:
`docs/proposals/2026-10-05-experience-offer-centric.md` §2–§3, §7 step 1; O-31, O-32, O-33.

New tables (all `ON DELETE CASCADE` from the page; RLS on, see below):

```
experience_guides      (experience_id → experience_pages, guide_id → guides ON DELETE RESTRICT,
                        role primary|backup, status active|paused, show_on_page, sort_order,
                        guide_price_override_cents, created_at)           PK (experience_id, guide_id)
experience_prices      (id, experience_id, days, anglers, guide_price_cents, currency,
                        valid_from, valid_to)    UNIQUE NULLS NOT DISTINCT (experience_id, days, anglers, valid_from)
experience_slug_aliases(slug PK, experience_id)
```

| Rule | Enforced by |
|---|---|
| at most one `primary` + `active` guide per page | partial unique index `experience_guides_one_primary` |
| override ≤ 115% of the base price; NULL always allowed; no base price ⇒ rejected (O-32) | trigger `experience_guides_check_override` (SECURITY INVOKER) |
| base price = `days = 1`, `anglers = max_anglers_per_guide`, valid today, latest `valid_from` | same trigger |
| two undated rows for one (page, days, anglers) | `NULLS NOT DISTINCT` on the unique constraint |

The override is checked **only when it is written**; it is not re-validated when prices
change (known gap → FA-1.56 shows a warning). `experience_prices` is **empty** after the
migration — the admin enters prices in FA-1.56 (whether `price_from` is net of the FA fee,
and per person or flat, is unresolved; check before FA-1.57). The angler-facing total is
`guide_price_cents × (1 + fee_pct)`, computed, never stored.

New columns:
- `experience_pages`: `offer_mode fixed|custom`, `price_from_cents`, `price_to_cents`,
  `fee_pct` (0.20), `max_anglers_per_guide` (2), `min_days`, `max_days`, `page_version 1|2`
  (1), `suited_for`, `not_suited_for`, `expectations_text`, `skill_level 1–5`,
  `walking_km_min/max`, `day_schedule`, `nearest_airport`, `suggested_lodging`,
  `license_info`, `tip_guidance_text`, `weather_policy_text`, `response_sla_hours` (24),
  `offer_eta_text`.
- `experience_page_options`: `kind variant|archetype|addon`, `price_from_cents`,
  `price_to_cents`, `currency`, `duration_days_min/max`, `sample_itinerary`.
- `guides`: `association`, `response_time_hours`, `gear_text`.
- `reviews`: `experience_id → experience_pages ON DELETE SET NULL` (no backfill).
- `inquiries`: `brief jsonb` — shape validated in code, not in the DB.

Backfill (in the migration, idempotent): current `guide_id` → `experience_guides` as
`primary`; `offer_mode = 'custom'` for Iceland/Norway/Finland (case-insensitive);
`price_from_cents = round(price_from × 100)` on pages and options; option `kind`
(`archetype` on custom pages, `variant` otherwise) and `currency` copied from the page.

**RLS:** public reads rows of the three new tables only when their page has
`status = 'active'`; writes are admin only (`FOR ALL TO authenticated`, `profiles.role =
'admin'`). Unlike `experience_page_options`, whose policy is open to everyone. As with
`agent_knowledge`, `REVOKE ALL … FROM anon, authenticated` first, then `SELECT` back to
both and `INSERT/UPDATE/DELETE` to `authenticated`; `service_role` gets `ALL`.

### Added in FA-1.63 — `experience_pages.hero_facts` (O-39 a)
`hero_facts jsonb` — nullable, no default, no backfill, no CHECK. The S1 hero chips and
two S3 "At a glance" cards typed by hand in the v2 admin tab:
`{location?, day_length? full_day|half_day|multi_day, group_size?, season?,
gear_included? boolean, start_pickup?}`. Every key is optional; NULL, an absent key or an
empty string = computed as before (`region`, `min/max_days`, `max_anglers_per_guide`,
`season_months`, `includes`, `meeting_point_*`), chip by chip. Shape: `heroFactsSchema`
(writer, `saveExperienceV2HeroFacts`) and `parseHeroFacts` (reader, null on anything else).

### Added in FA-1.68 — `testimonials` (client testimonials for the banner)
Migration `20261012000000_add_testimonials.sql`. One row = one quote from a client:
copied from Trustpilot, or sent to FA directly (often with a photo that is not on
Trustpilot). `reviews` cannot hold these — it needs an inquiry and a link token. Edited in
`/admin/testimonials` and, since FA-A.39, in the new panel's Reviews (`/reviews`), both through
`@fa/db/testimonials-write`; shown by the banner in FA-1.69.

```
testimonials (id, quote, author_name, author_country, trip_country, rating, photo_url,
              source, source_url, consent_confirmed_at, consent_note, is_active,
              sort_order, inquiry_id, created_at, updated_at)
```

`source ∈ trustpilot | direct` (CHECK). `author_country` is ISO alpha-2, as
`inquiries.angler_country`; `trip_country` is the destination name from `COUNTRIES`, as
`experience_pages.country` holds it on prod — NULL = a general testimonial. `photo_url`
points into the existing `guide-photos` bucket, folder `testimonials/` (O-47 a).
`consent_note` is internal and never leaves the server.
`inquiry_id` (FA-A.39, migration `20261226110000_fa_a39_testimonial_client.sql`) says which client the
review is about, for the panel only: optional, and no public read names it. Deleting the inquiry
leaves the review without a client (`ON DELETE SET NULL`). `photo_layout` follows the photo's shape
when a photo is uploaded in the new panel, and stays while the photo stays.

| Rule | Enforced by |
|---|---|
| `quote` not blank, ≤ 1000 chars; `author_name` not blank, ≤ 80 | `testimonials_quote_*`, `testimonials_author_name_*` |
| `author_country` two capital letters | `testimonials_author_country_check` |
| `trip_country` only from `COUNTRIES` | `testimonials_trip_country_check` (sync test: `agentKnowledgeCountries.test.ts`) |
| `rating` 1–5 or NULL | `testimonials_rating_check` |
| `source_url` only `https://` | `testimonials_source_url_https` |
| `trustpilot` ⇒ `source_url` on `trustpilot.com` or a subdomain | `testimonials_trustpilot_needs_url` |
| active ⇒ `consent_confirmed_at IS NOT NULL` | `testimonials_active_needs_consent` |
| `updated_at` on every UPDATE | trigger on `public.set_updated_at()` |

Which one the banner shows (O-46 a): the first active row by `sort_order` with
`trip_country` = the page's country, else the first active general row, else none.

**RLS:** enabled, **no policy** — as `reviews` after FA-1.59 — plus
`REVOKE ALL … FROM anon, authenticated`, so the anon key gets `42501 permission denied`
on read and write, as on `reviews` (tj D3, 2026-10-24). Reads and writes go through the
service role on the server only — the data layer and the admin actions behind
`requireAdmin()` arrive in the FA-1.68 code PR, after this migration is on prod.

### Added in FA-1.83 — `blog_posts` (blog articles)
Migration `20261110000000_add_blog_posts.sql`. One row = one article; before, an article was
an entry in `src/lib/blog-data.ts` plus a JSX component, and publishing meant a deploy.
Since FA-A.39 both panels write it through `@fa/db/blog-write`.
The Norway article is the first row (data migration `20261110010000_…`, applied before the
code that reads the table). Written in the admin editor from FA-1.84; read by `/blog`,
`/blog/[slug]`, the sitemap and the hubs' article links.

```
blog_posts (id, slug, title, seo_title, description, body_md, image_url, image_alt,
            category, country, guide_id, status, published_at, created_at, updated_at)
```

`status ∈ draft | published` (CHECK). `body_md` is Markdown (GFM tables) plus four named blocks
(`:::warning`, `:::info`, `:::stat{…}`, `::photo{…}` — `src/lib/blog/article-markdown.ts`),
rendered to React components, never as raw HTML. `country` uses the `COUNTRIES` list, NULL =
general; `category` is free text until the editor closes the list; `guide_id` is optional.
"Published" is the one definition of "not a stub".

| Rule | Enforced by |
|---|---|
| `slug` unique, lower-case words joined by single hyphens, ≤ 100 | `blog_posts_slug_key`, `blog_posts_slug_format` |
| `seo_title` ≤ 60, `description` ≤ 155 | `blog_posts_seo_title_length`, `blog_posts_description_length` |
| `image_url` is a site path or https — no `javascript:`, `data:`, `//host` | `blog_posts_image_url_shape` |
| `country` only from `COUNTRIES` | `blog_posts_country_check` (sync test: `agentKnowledgeCountries.test.ts`) |
| A published row has SEO title, description, body, image, alt text and `published_at` | `blog_posts_published_complete` |

**RLS:** enabled; one policy, `Public reads published blog posts` (`SELECT` to anon and
authenticated, `status = 'published'`). No write policy, and `INSERT/UPDATE/DELETE` are
revoked from both roles; writes go through the service role after `requireAdmin()` (tj C1,
2026-11-10). Reads use the anon client in `packages/db/src/queries.ts` (`getBlogPosts`,
`getBlogPost`), cached 5 minutes under the `blog` tag.

### Added in FA-A.10 — guide facts and the price list
Migration `20261219010000_fa_a10_guide_facts.sql`; `20261219140000_fa_a11_withdraw_and_price_clash.sql` adds the
price-clash rule, withdraw, typed values and `guide_price_entry_save`. Read and written by the Guides screen (`apps/admin`, FA-A.11).

```
guide_field_values       (id, guide_id, field_key, value jsonb, state, source_kind, source_ref, source_quote,
                          corrects_id, created_by, created_at, decided_by, decided_at, superseded_at)
guide_price_entries      (id, guide_id, name, area_id, currency, valid_from, valid_to, + state … superseded_at as above)
guide_price_entry_prices (entry_id, anglers, price_cents)      -- price for the whole group
```

`state ∈ proposed | confirmed | superseded | rejected`; `source_kind ∈ old_column | conversation | person`.
The field list, types and allowed values are in code: `packages/db/src/shared/guides/fields.ts`.
A row is never edited, only its state changes: a correction is a new confirmed row (`corrects_id`),
the value it replaces becomes `superseded`. A withdrawn value is `superseded` too, with no newer row; who withdrew
it is in `audit_log`. `area_id` points at an area of the same guide (FA-A.12, below); NULL = all areas.

| Rule | Enforced by |
|---|---|
| At most one confirmed value per guide and field | partial unique index `guide_field_values_one_confirmed` |
| No two confirmed price entries of a guide with the same name (case and outer spaces ignored), the same area (none = none) and a shared day | exclusion constraint `guide_price_entries_no_clash` (`btree_gist`); `guide_price_entry_save` replaces or re-dates the old entries in the same transaction |
| Every change writes its `audit_log` row (`changed_by` = the person) in the same transaction | functions `guide_field_*`, `guide_price_entry_*` |
| A value already waiting, confirmed, or decided about from the same source is not proposed again | `guide_field_propose`, `guide_price_entry_propose` |
| Amounts are integer minor units (×100 for every currency) | `price_cents BIGINT`, `> 0` |

Price rule (`packages/db/src/shared/guides/price.ts`): guide = P − 10%, client = P + 20%, deposit = client − guide.

**RLS:** enabled, **no policy on purpose**, all privileges revoked from `anon` and `authenticated`:
no session reads or writes, an admin's neither. Access only through `packages/db/src/guides/*`
(service client) after the caller's guard; EXECUTE on the functions is the service role's alone.

### Added in FA-A.12 — guide areas
Migration `20261220010000_fa_a12_guide_areas.sql`. The regions where a guide works, drawn on a map on the guide's card.

```
guide_areas (id, guide_id, name, shape geometry(MultiPolygon, 4326), version,
             created_by, created_at, updated_by, updated_at, deleted_by, deleted_at)
guide_price_entries.(guide_id, area_id) → guide_areas.(guide_id, id)
```

An area is in force as soon as it is drawn (no proposals). It is changed in place; `audit_log` has the earlier
name and shape. Deleting sets `deleted_at`, so entries in the history keep their area. `version` goes up with every
change, and a change of an older version is refused.

| Rule | Enforced by |
|---|---|
| One current area per guide and name (case and outer spaces ignored); a deleted name is free again | partial unique index `guide_areas_one_name` |
| The shape is one or more polygons: valid, not empty, within the world's bounds, at most 2000 points | column type, `CHECK guide_areas_shape_*` |
| An entry points only at an area of its own guide | foreign key `guide_price_entries_area_fkey` |
| A waiting or confirmed entry is never pinned to a deleted area | trigger `guide_price_entries_current_area` |
| Deleting an area with prices needs one choice for all of them: to all areas, or to the history (waiting ones: rejected) | `guide_area_delete`, under the price-list lock; a price clash is answered as in `guide_price_entry_save` |
| Every change writes its `audit_log` row (`changed_by` = the person) in the same transaction | functions `guide_area_*` |

**RLS:** enabled, no policy, all privileges revoked, EXECUTE for the service role only, as for the price list.

### Added in FA-A.17 — locations
Migration `20261223150000_fa_a17_locations.sql`. Countries and places FA sends clients to, on the second tab of Guides. Nothing on the
public site reads them; `countries`, `regions`, `waters` and `agent_knowledge` are other things and stay as they are.

```
locations             (id, kind, parent_id, parent_kind, name, created_by, created_at, hidden_by, hidden_at)
location_field_values (id, location_id, field_key, value jsonb, + state … superseded_at as guide_field_values)
location_guides       (location_id, guide_id, rank)          -- rank 1 = first choice, 2 and up = backups in order
location_fact_runs    (id, location_id, started_by, started_at, finished_at, status, model, messages_found, messages_read,
                       proposals_written, proposals_dropped, input_tokens, output_tokens, cost_micros, failure)
```

`kind ∈ country | place`; a place has a country as its parent. The 16 fields are in code: `packages/db/src/shared/locations/fields.ts`,
with the types and value checks of the guide fields (`shared/facts/field.ts`). A place without a confirmed value shows its country's
confirmed one: that is worked out when read, never stored. The client price is worked out too, from the confirmed, not expired price
entries of the location's guides (`shared/locations/price-lines.ts`). Hiding sets `hidden_at`; everything below it stays.

| Rule | Enforced by |
|---|---|
| A place lies under a country, never under a place | foreign key `locations_parent_is_country`, `CHECK locations_place_has_country` |
| A country is one of `COUNTRIES` | `CHECK locations_country_check`; `locations-schema.test.ts` compares the two lists |
| One visible country per name, one visible place per country and name (case ignored); a hidden name is free again | partial unique indexes `locations_one_country`, `locations_one_place` |
| At most one confirmed value per location and field | partial unique index `location_field_values_one_confirmed` |
| One first choice, no guide twice, no rank twice | `location_guides_one_per_rank`, primary key |
| Nothing is written about a hidden location; a list changed meanwhile is not overwritten | functions `location_*` (`P0002`, `55000`) |
| Every change writes its `audit_log` row (`changed_by` = the person) in the same transaction | functions `location_*`; the guides of a location are one row with the list before and after |
| A value already waiting, confirmed, or read before from the same quote is not proposed again | `location_field_propose` |

**RLS:** enabled, no policy, all privileges revoked, EXECUTE for the service role only, as for guide facts.

### Added in FA-A.20 — phases of an inquiry

`inquiries.status` allows `postponed`; `handed_over` stays allowed but means `paid` (see
`docs/deferred-tasks.md`). New nullable columns on `inquiries`:
- `handed_over_at timestamptz`, `handed_over_by uuid → auth.users ON DELETE SET NULL` — the
  handover tick (`inquiries_handed_over_check`: no person without a time).
- `postponed_until date`, `postponed_from text`, `postponed_client_wrote_at timestamptz` —
  `inquiries_postponed_check`: the first two are set exactly while `status = 'postponed'`
  (`postponed_from` is a phase before payment), all three are NULL otherwise. Any write that
  moves the status off `postponed` must clear them.

### Added in FA-A.21 — `inquiry_ai_summaries` (the AI summary of an inquiry)

One row per inquiry (`inquiry_id` is the key, `ON DELETE CASCADE`), written only by the AI pass
(`01-architecture.md` §4). RLS on; `anon` and `authenticated` have no grant at all, an admin session
included: the panels read it through the service client after their own guard.
- `headline` (the sentence for the list), `details` `{agreed[], missing[], next_step, whose_move}` (`whose_move` since FA-A.47), `written_at`,
  `up_to_message_id` — NULL until the first pass succeeds.
- `trip_location`, `trip_party_size`, `trip_days`, `value_cents` + `value_currency` — what the AI read;
  never copied over the columns of `inquiries`.
- `started_run`, `started_at`, `saved_run`, `read_at` — order of the passes.
Functions, `service_role` only: `inquiry_ai_begin` (takes the next number), `inquiry_ai_due` and
`inquiry_ai_is_due` (open inquiries with something the summary does not cover).

### Added in FA-A.13 — the conversation archive

Migration `20261220100000_fa_a13_conversation_archive.sql`. Conversations from exports, separate from `messages` (live inquiries).

```
archive_imports              (id, file_name, channel, status, imported_by, storage_path, conversations, messages,
                              new_messages, failures text[], created_at, finished_at)
archive_conversations        (id, channel, match_key, title, is_group, participants, guide_id, inquiry_id, person_kind,
                              matched_by, assigned_by, assigned_at, message_count, first_at, last_at, created_at)
archive_messages             (id, conversation_id, import_id, author, direction, occurred_at, position, subject, body,
                              media, external_id, dedup_key, created_at)
archive_documents            (id, conversation_id, import_id, body, content_hash, created_at)      -- guide profiles .md
archive_import_conversations (import_id, conversation_id, messages, new_messages)
```

`channel ∈ whatsapp | instagram | messenger | email | imessage | profile`. `person_kind` is generated: `guide`
(`guide_id`), `client` (`inquiry_id`, the oldest inquiry with that e-mail) or `unknown`.

| Rule | Enforced by |
|---|---|
| The same message is stored once | `archive_messages_dedup_unique` (key + conversation), `archive_messages_external_id_unique` (Message-ID, iMessage guid) |
| `archive_messages.id` is stable: an import never replaces a stored message | `archive_save_conversation` (`ON CONFLICT DO NOTHING`) |
| A group is attached only by a person | `archive_conversations_group_manual` |
| An import never changes a person already set | `archive_save_conversation` |
| Skipping removes the content; the audit row holds channel and count only | `ON DELETE CASCADE`, `archive_skip_conversation` |
| The e-mails of `messages` are copied once, without drafts | `archive_copy_inquiry_emails` (key `src:<messages.id>`) |

**Access:** service role only; `anon` and `authenticated` have no grant. Bucket `archive-uploads`: private, 50 MiB,
zip only, RESTRICTIVE policy against browser roles; holds a file only while it is processed.

### Added in FA-A.23 — `inquiry_read_starts`, `inquiry_read_marks` (what each person has read)

Behind the unread dot of the new panel. RLS on; `anon` and `authenticated` have no grant at all, an
admin session included.
- `inquiry_read_starts` (`user_id` is the key, `started_at`) — the first time a person opened the
  Inquiries list; whatever arrived earlier is not unread for them.
- `inquiry_read_marks` (`inquiry_id` + `user_id` is the key, `seen_through`) — how far a person has read
  one inquiry, as the `messages.created_at` of the newest message that was on the screen.

### Added in FA-7.19 — e-mail texts, mail threads, attachments

Migrations `20261220120000_fa_7_19_email_templates.sql`, `…120100_fa_7_19_email_threads.sql`,
`…120200_fa_7_19_message_attachments_bucket.sql`.

```
email_templates (key PK text, subject, preheader, eyebrow, heading, body, steps jsonb, cta_label, signature,
                 updated_at, updated_by)
messages        + email_message_id, email_in_reply_to, email_references text[], automatic boolean
inquiries       + email_thread_subject
```

**`email_templates`** — the texts of the mails a client gets from the system, one row per mail
(`inquiry_received_angler`, `deposit_link_angler`, `deposit_confirmed_angler`), edited in the new panel. Plain
text with the variables `{firstName} {tripTitle} {replyBy} {guideName} {dates} {ref} {country}`; the list and its
check live in code. `body`: paragraphs split by an empty line, a line `---` splits the text above the card from the
text at the end. `steps`: `{eyebrow, title, items[{title, text}]}` or NULL. A missing row is not an error — the
sender uses the same texts kept in code.

| Rule | Enforced by |
|---|---|
| Only `admin` and `staff` read a row or change its texts; nobody adds or removes a mail through the API | two policies + column grants (`SELECT`, `UPDATE` of the eight text columns); no grant for `anon` |
| `key` never changes; `updated_at` and `updated_by` are not the caller's to set | `email_templates_stamp` (BEFORE UPDATE): a signed-in user is recorded as themselves, the service role names the person it checked |
| Every change of a text is in `audit_log` | `email_templates_audit` (AFTER UPDATE): `table_name = 'email_templates'`, `record_id` NULL (it is a uuid, the key is text), the key first in `old_data` / `new_data`, then only the texts that changed |
| A subject, preheader, eyebrow, heading and button label are one line | CHECK constraints |

**Mail threads.** `messages.thread_key` held a Message-ID we generated; Amazon SES replaces it, so no mailbox knew
it. `email_message_id` is the id as mailboxes know it (read back from Resend after a send; taken from the mail for
inbound and for copies of what FA sends from its own mailbox), `email_in_reply_to` and `email_references` the two
other header values of RFC 5322 §3.6.4. All three are checked for shape — they go back out as headers.
`inquiries.email_thread_subject` is the subject of the client's thread without "Re:", set by the first e-mail to the
client. Nothing is backfilled: the id of an older mail is looked up in Resend when a reply needs it.

**`messages.automatic`** — a mail the system sent on an event (inquiry received, deposit link). Always outbound
with `drafted_by` NULL (`messages_automatic_is_system_mail`). It is shown in the conversation and starts the mail
thread; every reader that asks "did FA answer?" skips it, and so does `inquiry_ai_is_due`.

**Attachments.** Which files went out with a message is in `messages.media` (`{type: "file", path, name, mime,
size}`; WhatsApp inbound keeps `{type, id}`). Bucket `message-attachments`: private, 25 MiB a file, PDF / JPG / PNG /
HEIC / WEBP / DOCX / XLSX only, RESTRICTIVE policy against the browser roles — files move only through signed URLs
the server issues after its own check.

### Added in FA-7.20 — the season page and the newsletter sign-ups

Migration `20261222180000_fa_7_20_season_page.sql`.

```
site_pages         (id PK, slug UNIQUE, visible, texts jsonb, updated_at, updated_by)
newsletter_signups (id PK, email, list, consent_text, source_path, requested_at, token_hash UNIQUE,
                    token_expires_at, confirmed_at; UNIQUE (email, list))
```

**`site_pages`** — pages of the site that sit under no country hub; today one row, `2027`. The layout is in
code, `texts` is a flat object of strings whose keys and limits are in
`packages/db/src/shared/season-page/texts.ts`. It also holds the words of the confirmation mail.
**`newsletter_signups`** — one row per address and form: `news` (the ticket, no discount) or `season_one_crew`
(the 10% block). **Only a row with `confirmed_at` may be written to.** A
sign-up from `/2027` gets it from the link in the mail, one from the checkbox of an inquiry form at once (FA-7.23; the
table's COMMENT still names the link only). The site never says whether an address is a
client's; the panel shows it, computed from a deposit paid in 2026 (`listSignups()`), not stored.

| Rule | Enforced by |
|---|---|
| The public reads a page only while it is visible, and never who changed it | RLS policy + column grants on `site_pages` |
| Every change of a text or of `visible` is in `audit_log` | `site_pages_audit` (AFTER UPDATE) |
| `anon` neither reads nor writes a sign-up; `admin` and `staff` read all but the token; only the server writes | grants + policy on `newsletter_signups` |
| The token in the link is not in the database, only its SHA-256 | `newsletter_signups_token_hash_shape` |
| An address is stored in lower case, with the consent text the person saw | CHECK constraints |

### Added in FA-7.22 — newsletters from the panel

Migration `20261223160000_fa_7_22_newsletters.sql`.

```
newsletters (id PK, status, subject, inbox_text, content jsonb, signature, html, body_text, tested_hash, tested_at,
             scheduled_at, sending_at, campaign_requested_at, sent_at, recipient_count, resend_broadcast_id UNIQUE,
             failure, created_at, created_by, updated_at, updated_by, sent_by)
```

One row per newsletter. `draft -> scheduled -> sending -> sent | failed`, or `draft -> sending` for "Send" now.
`content` is what the panel edits (top graphic and blocks, plain texts only); `html` and `body_text` are the mail
as it goes out. The recipients are not stored here: they are the confirmed rows of `newsletter_signups`.

| Rule | Enforced by |
|---|---|
| Only a draft can be edited or removed; nothing about a sent one changes | `newsletters_guard` (BEFORE INSERT/UPDATE/DELETE) |
| Nothing is scheduled or sent unless exactly this mail went out as a test, and it holds the unsubscribe link | `newsletters_tested_as_sent` (`tested_hash` = `newsletter_content_hash()`) |
| Once Resend was asked for the campaign (`campaign_requested_at`), the row never becomes a draft again | `newsletters_guard` |
| `admin` and `staff` read, only the server writes | grants + policy on `newsletters` |
| Every status change, new draft and removed draft is in `audit_log` | `newsletters_audit`; a draft is removed through `newsletter_delete_draft()` |

**Bucket `newsletter-images`** — public, 5 MB a file, JPG, PNG, GIF, WebP. No browser role writes to it; a file gets in
through a signed address issued after `requireStaff()`, or from the server.
**`site_pages`, row `newsletter`** — the texts of the footer (`footerReason`, `footerUnsubscribe`, `footerCompany`).
It is not a page and is never visible.

### Added in FA-7.24 — `show_on_trips_map` on `landing_pages`

Migration `20261224100000_fa_7_24_trips_map_region.sql`.

```
landing_pages.show_on_trips_map  boolean NOT NULL DEFAULT false
```

When `true`, the page's hub/region appears as a card and a shaded map area on `/trips`, and all individual trip offers
under that hub are hidden from the listing and the map (they are represented by the card instead). Three pages may
have it set: `/iceland/trips`, `/new-zealand` hub, `/patagonia` hub — the `TRIP_REGIONS` constant in
`packages/db/src/shared/trips/trip-regions.ts` is the single source of truth.

| Rule | Enforced by |
|---|---|
| Only the three region pages in `TRIP_REGIONS` can set this column | `isTripRegionPage(hubSlug, slug, kind)` check in `saveLandingPage` (`packages/db/src/cms/landing-write.ts`) — rejects with an error on any other page |
| Match is on `hubSlug + slug + kind` (not just `hubSlug + slug`) | `isTripRegionPage` — prevents experience pages under the same hub from being accepted |

### Added in FA-A.34 — `inquiry_guide_terms`, and `inquiries` closed to the browser

Migration `20261223180000_fa_a34_client_ready.sql`.

```
inquiries.guide_assignment_no                       counts the changes of `assigned_guide_id` (trigger, any path)
inquiry_guide_terms (inquiry_id PK, no_dates_at, no_dates_by,
                     amount_cents, currency, lines jsonb, amount_confirmed_at, amount_confirmed_by, amount_assignment_no)
```

What a person confirmed for the guide of a paid client: the voucher exception ("no dates") and the amount the guide
receives. `lines` is a list of `{name, cents}` and may be empty.

| Rule | Enforced by |
|---|---|
| The amount is positive; lines have a name and add up exactly to it | CHECK with `guide_amount_lines_ok()` |
| The amount counts only for the assignment it was confirmed for (`amount_assignment_no` = `guide_assignment_no`), also after A -> B -> A | trigger on `inquiries`, read by `packages/core/src/inquiries/client-ready.ts` |
| Each change and its event are one transaction | `assign_guide()`, `allow_no_dates()`, `set_guide_amount()` |
| Which clients a guide sees | only `clientsForGuide()` / `clientForGuide()` in `packages/core/src/inquiries/guide-clients.ts` |

**RLS:** enabled, one policy, for `service_role` only; all privileges of `anon` and `authenticated` revoked, EXECUTE for the
service role only.
**Closed in the same migration:** `anon` and `authenticated` have no privilege on `inquiries` and
`inquiry_trip_details`, and the three policies that let an angler or a guide read them are gone. Everything reads
these tables on the server, after its own check of who is asking.

### Added in FA-A.35 — the client's own offer file

Migration `20261223200000_fa_a35_client_offer_file.sql`.

```
inquiries.has_custom_offer                          a person marked that this client has a custom offer; off by default
client_offer_files (id, inquiry_id, path, name, mime_type, size_bytes,
                    uploaded_by, created_at, retired_at, retired_by)
```

One row per version of the file. A replaced or removed one is retired, never deleted; without `retired_at` it is the
current one. The marker off keeps the files. The guide never gets the file.

| Rule | Enforced by |
|---|---|
| At most one current file per inquiry | partial unique index `client_offer_files_one_current` |
| PDF or DOCX, at most 25 MiB, stored under its own inquiry | CHECKs, and the bucket's own limits |
| What the file is, is decided from its content | `finishOfferUpload()` in `packages/core/src/offers/client-offer.ts` (a DOCX is a zip that names a Word document as its main part) |
| Each change and its event are one transaction; a change based on an older file is refused (`FA409`) | `client_offer_mark()`, `client_offer_file_add()`, `client_offer_file_withdraw()` |
| Only the current file of a marked client goes out with a reply | `currentOfferFile()`, asked before and after the copy in `packages/core/src/messages/card-reply.ts` |

**RLS:** enabled, one policy, for `service_role` only; all privileges of `anon` and `authenticated` revoked, EXECUTE for the
service role only.
**Bucket `client-offers`** — private, 25 MiB a file, PDF and DOCX, `<inquiry id>/<uuid>/<name>`, closed to every browser
session by a restrictive policy. A file gets in through a signed address issued after `requireStaff()`. The copy that goes
out with a reply is kept in `message-attachments`, so the conversation opens what the client got.

### Added in FA-A.40 — money: goals, refunds, Stripe fees, daily rates

Migration `20261225210000_fa_a40_money.sql`. Service role only, no session reads or calls any of it.

```
yearly_goals          (year PK, earned_eur_cents, bookings_per_month, ads_max_percent, updated_at, updated_by)
                      NULL in a goal: not set for that year
daily_rates           (day, currency, per_eur, published_on, created_at)  PK (day, currency)
                      one frozen rate per calendar day; add only, the service role cannot change or delete
ad_campaign_countries (campaign_name PK, country, set_at, set_by)
                      no row: "Not assigned"; Chile and Argentina are 'Patagonia'
deposit_refunds       (id, inquiry_id FK cascade, amount_cents, currency, refunded_on,
                       stripe_refund_id UNIQUE | marked_by, taken_back_at, taken_back_by, created_at)
                      counts while taken_back_at is NULL
stripe_fees           (balance_transaction_id PK, inquiry_id UNIQUE FK cascade, fee_cents, currency, charged_at)
                      inquiry_id NULL: the fee of a payout to our bank account; add only
fixed_costs           + first_month, last_month (first day of the month), amount_cents (generated)
manual_cost_entries   + spent_on, amount_cents (generated)
ad_campaigns          + spend_cents (generated); PLN
```

- `deposit_refunds_fit_deposit` (trigger) holds for every caller: a counting refund needs a paid deposit in
  the same currency, a date between the payment and today, and room in what is left of the deposit.
- `mark_refund`, `take_back_refund`, `record_stripe_refund` write the refund and its event in one transaction;
  `record_payment_fee` saves the fee of a deposit once. The last two change nothing for a payment that is not
  the one recorded on the inquiry (`deposit_stripe_session_id`).
- `change_fixed_fee` ends a fee with the previous month and starts a new row now, so past months keep the old
  amount. A fee switched off by the old panel (`active = false` alone) gets the current month as its last.
- A `fixed_costs` row with `first_month` NULL is from before FA-A.40 and its months are not set yet. One whose
  `last_month` is the month before `first_month` counts in no month.

### Added in FA-A.36 — what the client's offer says, and what the guide gets

Migration `20261224200000_fa_a36_offer_fields.sql`.

```
client_offer_files.replaces_file_id                the version this one replaced; empty after "Remove"
client_offer_readings (file_id, state, attempt, started_at, started_by, finished_at, model,
                       input_tokens, output_tokens, rev)
                                                    one reading per version: reading, done, failed, no_text (a scan)
client_offer_fields (file_id, field, options, picked, value, typed_at, typed_by, ticked_at, ticked_by, rev)
                                                    eleven rows per version that was read; `options` is what the file says,
                                                    [{ value, passages: [{ quote, page }] }], page empty for a Word file
client_offer_publications (id, inquiry_id, file_id, fields, published_at, published_by, ended_at, ended_by)
                                                    "Confirm": a snapshot of the ticked fields, [{ field, value }]
```

AI proposes `options`; a person picks, types and ticks; only ticked fields are published. The guide's version changes only
with the next "Confirm". `dates` holds `YYYY-MM-DD/YYYY-MM-DD`, or `--MM-DD/--MM-DD` when the file names no year.

| Rule | Enforced by |
|---|---|
| A value read by AI has a passage of the file behind it, on the page our code found it on | `checkOfferAnswer()` in `packages/core/src/offers/read-offer-file.ts`; the shape by `client_offer_options_ok()` |
| No tick without a value; several options need a pick first | CHECK, `client_offer_field_tick()`, `client_offer_field_type()` |
| Only ticked fields are published, and the caller names none | `client_offer_publish()` |
| At most one current publication per inquiry | partial unique index |
| A change based on an older file, field or set of fields is refused (`FA409`) | `rev` of the field and of the reading, `lock_client_offer_file()`, `lock_client_offer_field()` |
| After "Replace", a field read the same keeps the tick and the person's part; after a failed reading, a scan or "Remove" nothing is kept | `client_offer_read_finish()` |
| "Remove" ends the publication in the same transaction, with one event | `client_offer_file_withdraw()` |
| What the guide gets | only `publishedOfferForInquiry()` in `packages/core/src/offers/offer-reading.ts`; the caller first checks that the guide sees this client |

**RLS:** enabled on the three tables, one policy each, for `service_role` only; all privileges of `anon` and
`authenticated` revoked, EXECUTE for the service role only.

### Added in FA-A.37 — inquiries without an e-mail, conversations from screenshots
```
inquiries.angler_email       may be empty; no longer required
inquiries.angler_instagram   the client's Instagram name, lower case, without @; team only, never shown to a guide
inquiries.party_size         may be empty: the client has not said (the default 1 stays for the public form)
inquiry_events.source        + 'import': a real message with its real time, copied from a screenshot by a person
```

The screenshots themselves are stored nowhere.

| Rule | Enforced by |
|---|---|
| Every inquiry has an e-mail, a phone or an Instagram name; blank text is not a contact | CHECK `inquiries_one_contact`, `inquiries_angler_instagram_format` |
| Messages, their events and "read by the person who added them" are one transaction | `add_conversation_messages()` |
| A message is not added twice: the caller names the messages it compared with, and another one there by now is refused (`FA409`) | `add_conversation_messages()`, under a lock on the inquiry |
| A new inquiry, its messages and all events are one transaction; the same form sent twice makes one inquiry | `create_inquiry_from_panel()` |
| It starts in `qualifying` when a message of ours is among them, otherwise in `new` | `create_inquiry_from_panel()` |
| An e-mail is added only where there is none | `set_inquiry_email()` (`FA409` otherwise); the event carries no address |
| Who it may be is a proposal, compared by whole values, never by a pattern | `find_client_inquiries()`, read only |

EXECUTE for the service role only.

### Added in FA-A.42 — ordering an offer inside the team

Migration `20261225200000_fa_a42_offer_requests.sql`.

```
offer_requests (id, inquiry_id, assignee_id, asked_by, asked_at,
                wants, trip_dates, anglers, budget, deadline,       what a person accepted; `deadline` is a day in Warsaw
                state, stale_file_id, ready_at, ready_by,           asked → ready → sent, or withdrawn
                closed_at, closed_by, sent_message_id,              the reply that carried the offer; empty after "Mark as sent"
                email_state, email_started_at)                      sending, sent, failed
```

One row per order; an inquiry can have several, one after another. AI proposes the fields and nothing is stored before a
person accepts them; afterwards only the deadline can change. A lost or cancelled client leaves the lists, the order stays.

| Rule | Enforced by |
|---|---|
| At most one open order (asked or ready) per inquiry | partial unique index `offer_requests_one_open` |
| A proposed deadline stands on words of the message it names, written by the client or by us to the client | `checkOfferBrief()` in `packages/core/src/offers/offer-brief.ts` |
| No order without a deadline, with one in the past, for someone outside the team, for a lost or cancelled client | `offer_request_add()`, `check_offer_deadline()` |
| "Offer ready" needs a current file uploaded after the order | `offer_request_ready()`, `stale_file_id` |
| Removing the file of a ready offer sends the order back to be prepared; the marker stays on while an order is open | `client_offer_file_withdraw()`, `client_offer_mark()` |
| A reply closes the order only when it went out with the offer file | `offer_request_sent_with()`, called by `sendCardReply()` |
| One e-mail per order; "Send again" only after a failure or two minutes of silence | `offer_request_email_again()`, `offer_request_email_done()` |

**RLS:** enabled, one policy, for `service_role` only; all privileges of `anon` and `authenticated` revoked, EXECUTE for the
service role only.

### Still in `public`, dead or near-dead (candidates for later tasks)
`guide_images` (admin insert + guide profile read — FA-1.07/1.08),
`guide_submissions` (read-only archive; writer component unrendered — FA-1.07),
`audit_log` (written by `audit_trigger_fn` on `guides`, `guide_images` triggers;
             no reader in `src` — investigate before dropping; stage 4),
`expedition_waters` (3 rows), `regions` (16 rows), `guide_private` (18 rows) — have data, not in FA-1.02 scope.
`spatial_ref_sys` and PostGIS functions `search_trips_near`, `get_licenses_for_point`,
`import_license_zone` — etap 4.

### Removed from the product in FA-1.06
The public guide-application funnel (`/guides/apply` → `leads`) — 0 rows, table
archived, 301 to `/guides`. The legacy `experiences` admin editor
(`/admin/guides/[id]/trips/*`). The marketplace `bookings` actions and the
`booking_fee` branch of the Stripe Connect webhook.

### Known wrong-but-live
- Money as `NUMERIC` euros; one global FX rate in `finance_settings`.
- Revenue computed as `offer_deposit_eur ?? deposit_amount ?? internal_commission_eur`.
- `status` set by hand for 5 of 10 values; `stage_reached` maintained by trigger.
- Availability = one row per blocked day (`guide_unavailable_dates`), ~730 rows per
  guide per "open season".
- Storage bucket `review-media` has no policy migration.

## 2. Target state

Conventions: cents + currency, `created_at`/`updated_at` everywhere, explicit `ON
DELETE`, RLS + policy on every table, plural names, no foreign prefixes on another
table's columns.

```sql
customers        (id, email_normalized UNIQUE, name, phone, country, first_inquiry_at)
destinations     (id, slug, name, country, region, season, status, first_contact_at, target_live_at, live_at)
guide_destinations (guide_id, destination_id, status ∈ candidate|vetted|active, vetted_at)
guides           (… minus stripe_*, iban*, calendar_*, average_rating, total_reviews; plus season_from, season_to, boat jsonb)
guide_photos     (unchanged)
guide_blocked_dates (guide_id, date_from, date_to, reason)
experiences      (= experience_pages + destination_id + max_guests − special_attraction_*)
experience_options (= experience_page_options)
inquiries        (identity, contact, request, attribution[source,gclid,utm], classification,
                  qualified, brief jsonb, brief_completed_at, trip_start_date, trip_end_date,
                  assignment, agent state, status, stage_reached, lost_reason, notes)
offers           (inquiry_id, version, status, token, totals in cents, options, plan, licence, map, photos, schedule)
payments         (inquiry_id, offer_id, kind ∈ deposit|balance|refund, provider ids, amount_cents, currency, status, paid_at)
deals            (inquiry_id PK, offer_id, total_cents, commission_cents, currency, fx_rate_pln, recognized_at)
inquiry_events   (see 01-architecture.md §3)
agent_knowledge  (kind, country, guide_id, title, body, active, updated_by) — unchanged from FA-1.22
messages         (= lead_messages + external_id UNIQUE + thread_id)
unmatched_messages (+ resolved_inquiry_id, resolved_at)
reviews          (+ guide_id, inquiry_id explicit)
incidents        (inquiry_id, kind ∈ complaint|refund|safety, severity, opened_at, resolved_at)
guide_applications (= leads + first_contact_at)
guide_intake_forms / guide_intake_responses (+ application_id, guide_id nullable)
ad_campaigns, ad_campaign_defs (+ destination_id), fixed_costs, manual_cost_entries (cents)
fx_rates         (date, base, quote, rate)
metric_snapshots (metric_key, period_start, period_end, granularity, value, unit, source)
checklist_items  (group_key ∈ legal|branding|compliance, key, label, done, done_at, reviewed_at)
profiles         (id, role)
```

Materialised views: `mv_inquiry_facts`, `mv_weekly_metrics`, `mv_monthly_cohorts`,
`mv_guide_performance`, `mv_destination_status`, `mv_channel_costs`.

Full DDL sketches: `REBUILD_PLAN.md` §4–5.

## 3. Mapping old → new (stage 4 backfill)

| Old | New |
|---|---|
| `inquiries.offer_total_eur`, `offer_deposit_eur` | `offers.total_cents`, `deposit_cents` (×100), `currency='EUR'` |
| `inquiries.offer_token`, `offer_token_expires_at`, `offer_sent_at` | `offers.token`, `token_expires_at`, `sent_at` |
| `inquiries.offer_{trip_plan,notes,inclusions,what_to_bring,questions,answers,license_*,refund_reason,location*,photos,schedule,options}`, `selected_option_id` | `offers.*` 1:1 |
| `inquiries.deposit_amount`, `deposit_stripe_session_id`, `deposit_paid_at` | `payments(kind='deposit', provider='stripe', amount_cents, provider_session_id, paid_at, status='paid')` |
| `inquiries.internal_deal_total_eur`, `internal_commission_eur`, `deal_currency` | `deals.total_cents`, `commission_cents`, `currency`, `fx_rate_pln` |
| `inquiry_trip_details.*` | `inquiries.brief` |
| `guide_unavailable_dates(guide_id, date)` | `guide_blocked_dates` ranges (merge consecutive days) |
| `experiences.max_guests` | `experience_pages.max_guests` via `trip_id` |
| `inquiries.angler_email` (normalised) | `customers.email_normalized` + `inquiries.customer_id` |
| `inquiries.trip_country` + published experiences | `destinations` + `experiences.destination_id` |
| `lead_messages` | `messages` |
| `leads` | `guide_applications`; `guides.lead_id` → `application_id` |
| `guides.boat_*` (5) | `guides.boat` jsonb |
| `guides.average_rating`, `total_reviews` | computed from `reviews` |

## 4. Order of schema operations

1. Stage 1: `supabase db pull` baseline → `drop_marketplace_leftovers` (dead tables that
   need no data move) → `inquiry_events` + `inquiries.qualified` → regenerate types.
2. Stage 4: create new tables **beside** old columns → backfill in a migration →
   switch `packages/core` → one week dual-read → `drop_legacy_inquiry_columns`, drop
   `experiences`/`inquiry_trip_details`/`guide_unavailable_dates`, rename
   `experience_pages → experiences`.
3. Stage 5: `metric_snapshots`, `fx_rates`, materialised views.

Every migration that drops or renames is preceded by a STOP gate and a `pg_dump`.
