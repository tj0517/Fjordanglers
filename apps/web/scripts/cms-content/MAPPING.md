# FA-7.15 — offer field → CMS page (one table for v1 and v2)

Source: `data/cms/source/<slug>.json`, written by `export-source.mjs`. It holds only what the offer's
**current template** shows publicly (a v1 page's v2-only columns and the reverse are dropped there,
and so are options v2 does not draw). So "the field is empty" below also covers "today's template
does not show it".

Rules for every row (PAGES.md "Zasady", `_cms-tory.md` contract):
- An empty source field gives no item and no section. Nothing is ever filled with a placeholder.
- A text over its limit is **never cut by the generator**. It goes on the gap list, and a shortened
  version goes in `corrections.json`, which the generator applies (old and new side by side in
  `docs/ops/cms-przeglad-experience.md`).
- No price and no guide is copied into a section. Prices and portraits are read from the offer at
  render (FA-7.13).
- Labels come from today's templates (v2 copy). No new sentences.
- Guide full names in texts → first name only (a correction, listed).

## Page (`landing_pages`, kind `experience`)

| Page field | Source | Empty | Too long |
|---|---|---|---|
| `meta_title` (≤60) | `meta_title`, else `experience_name` | — | shortened in corrections, main phrase kept, listed |
| `meta_description` (≤160) | `meta_description` | gap (the field is required) | shortened, listed |
| `h1` (≤120) | `experience_name` | — | gap (none today; max 68) |
| `hero_description` (≤1500) | `intro_text` | empty | gap (none; max 438) |
| `hero_gallery` (≤12) | `hero_image_url` + `gallery_image_urls`, deduplicated, in order | empty | photos 13+ → photo plan "do wyboru" |
| `cta_label` / `cta_href` | today's v2 label: `custom` → "Plan your trip", `fixed` and v1 → "Check availability"; `#zapytanie` | — | — |
| `back_href` | the offer's hub: `/norway`, `/sweden`, `/finland`, `/new-zealand`, `/patagonia` (Argentina + Chile) | — | — |
| `hero_style` / `visible` | `gallery` / `false` (FA-7.16 keeps it hidden) | — | — |
| — | `og_image_url` (v1 only; Taupo's is a site path, not a photo) | no CMS field → gap | — |

## Sections, in page order

| # | Type | Source field → section field | Empty | Too long / does not fit |
|---|---|---|---|---|
| 1 | `offer_summary` | `facts` ← today's v2 chips: location (`hero_facts.location` or `region, country`), length (`min_days`/`max_days` → "2–5 days"/"full day"), group (`1–N anglers / guide`), season (`season_months` → `seasonLabel`), "gear included" if `includes` names gear. `promises` ← the three v2 lines ("Inquiry is free and non-binding", "Deposit only after you accept the offer", "We answer within N h"). **No price** (null; read from the offer). | a fact with no source is left out | fact > 60 → gap |
| 2 | `rich_text` "About this trip" (eyebrow "The trip") | `body` ← `story_text` paragraphs + `catches_text`; v1 `content_photo_urls` (≤8) → `photos` | no story → no section | photos 9+ → "do wyboru" |
| 3 | `rich_text` per content-block group | `content_blocks` with `section: "waters"` → one section; the rest ("programs" / none) → one section. `body` = `### headline` + `text` per block; block photos → `photos` (≤8) | group empty → no section | photos 9+ → "do wyboru" |
| 4 | `species_cards` | `species_details[]`: `name`, `season` ← `seasonLabel(season_months)`, `text` ← `description`, `photos` ← `image_urls` or `image_url` (≤8) | no species → no section | `description` > 300 → corrections (1: Taupo, 378); `avg_size_text` → gap (no field) |
| 5 | `fact_grid` "At a glance" | today's v2 cards: Technique ← `technique`, Waters ← `environment`, Terrain ← `walking_km_*`, Start and pick-up ← `meeting_point_name` + `_description`; v1 adds Species ← `target_species` and Level ← `difficulty` / `physical_effort` | a card with no value is left out; none → no section | value > 200 → corrections (1: Magallanes meeting point, 231) |
| 6 | `included` | `includes` → `included`, `excludes` → `not_included`; v2 licence → "Fishing licence: <price_text>"; `tip_guidance_text` → "Tip for the guide: …" | both empty → no section | line > 200 → corrections (4); licence `links` → gap (no link field) |
| 7 | `checklist` "What to bring" | `what_to_bring` | empty → no section | line > 160 → corrections (1) |
| 8 | `timeline` "The day" | `day_schedule[]`: `time`, `title`, `text` ← `description` (v2 fixed offers only, like today) | empty → no section | title > 90 → corrections (1: Magallanes, 103) |
| 9 | `trip_cards` (v1 options only: Berra, Joakim) | per option: `title` ← `label`, `text` ← `description`, `species` ← `target_species`, `details` ≤4 ← catches / includes / what to bring / boat, `photos` ← option images; `offer_id` = this offer. **No price** (tj A) | — | `description` > 300 → corrections (2) |
| 10 | `guide_portraits` | `items: []`, no guide id (tj 2026-12-15); the guide comes from the offer | — | Tomi: no guide; Punta Arenas: guide hidden → gap list |
| 11 | `step_cards` "How booking works" | **shared** section (the Iceland text, tj C), reference only | — | `offer_eta_text` (3 NZ offers) → gap |
| 12 | `offer_prices` | `eyebrow` "Money", `heading` "Price" (v2 S9), `body` ← `weather_policy_text` (v2 shows it in its price section, S9; empty on all 19 offers today, so `body: null`). Rows from `experience_prices` at render. | the section stays; FA-7.13 draws nothing with no rows | — |
| 12b | `testimonial` "What anglers said" (tj 2026-12-16, FA-7.16) | nothing from the offer: `eyebrow` "Reviews", `heading` "What anglers said" (the Iceland pages' texts), cream; at render the active testimonial for the page hub's countries | no active testimonial → nothing drawn | — |
| 13 | `where_when` + season calendar | calendar (shared per hub, chosen by the page) ← `season_months` (months), species ← `species_details` names + first photo, only species with their own `season_months`; best = the species' own `peak_months`, else page `peak_months` ∩ species months; good = the rest (tj 2026-12-15). Month `note` ← `season_periods.title`. Info cards: v1 best months ("calendar"), `nearest_airport` ("pin"). | no season months → no calendar, no section; no species with months of its own → no calendar, offer months and peak on the gap list (North Island) | `season_periods.text` (34 of 36 over a note) → a `rich_text` "Season" section instead of the calendar; lodging links, map (`location_lat/lng`) → gap |
| 14 | `faq` | `faq[]` (`question`, `answer`) | empty → no section, on the gap list (no questions are invented) | — |
| 15 | `inquiry_form` | no options (`items: []`); FA-7.13 pins it to the offer | — | — |
| 16 | `rich_text` "The boat" (v1 only) | `boats[]`: `### heading` + `description`, `photos` ← `image_url` | empty → no section | — |

Not mapped, on purpose: the offer's own published reviews (v2 draws them before a country testimonial; 0 on prod on 2026-12-16), guide data, prices, related trips. The country testimonial is section 12b.

**Lost with the switch** (tj 2026-12-15; field names only, nothing exported): today's pages show the
guide's bio, years of experience, languages ("Guide speaks" in "At a glance"), Google rating and
review count (v2), and full name, rating, city, languages, tagline/bio and species expertise (v1).
`guide_portraits` shows first name, photo and base. Listed per page in the review doc; FA-7.13 → deferred.

**Prices in free text** (tj 2026-12-15): amounts and currencies in FAQ, story, content blocks and
lists stay as written. Every hit is listed per page in the review doc for Krzychu to check against the offer.

**Not in the export, gap list by name:** `location_area`, `location_spots` (the v1 map; empty on all 19
offers on 2026-12-15), `location_lat`/`location_lng` (no map section type).

## Shared content

- `data/cms/shared/how-booking-works.json`: one `step_cards` section, referenced by every page.
- `data/cms/calendars/<hub>--<key>.json`: one per distinct (months, species, best/good) set.
  Pages share one only when these are equal. Otherwise each page gets its own, and the gap list
  says which pages differ.

## Photos

The source is the `guide-photos` bucket (all 394 files there; 0 outside Storage). The target is
`landing/experience/<experience_id>/<file name>` (contract); calendar species photos go to
`landing/<hub>/_calendar/` (`hubCalendarPhotoFolder` in editor.ts). Alt text = `<experience_name> — photo N`, or the species or block headline
where there is one. `alt` is required, and it is a description, not new marketing copy.

## Applied after approval (2026-12-15)

- Calendar species photos go to `<hub>/_calendar/` (`hubCalendarPhotoFolder` in editor.ts), not
  `<hub>/_hub/`: the contract's `_hub` is the hub page's own folder.
- `offer_prices` texts are v2's S9: eyebrow "Money", heading "Price".
- Photos over 10 MiB (10 found by the dry run) are named in `corrections.json` → `oversized_photos`
  and never placed; the next photo takes their slot (tj D).
- Joakim's option labels "(€650)" / "(€450)" lose the amount: an option price is not shown (tj A).
- SEO descriptions shortened without their "From €…" price: a frozen price in page meta does not
  follow the offer (contract: prices come from the offer). Old and new text are side by side in the review doc.
- Structure-only source keys (`content_blocks[].section` — waters / programs) are counted as structure
  by the comparison, not as content.
- Second round (tj 2026-12-15): the export keeps `species_details[].peak_months` on v2; calendar best months
  follow it. A species without its own months is left off the calendar and listed (14); its species card stays.
  A page left with no calendar species gets no calendar (North Island), its months and peak on the gap list.

## FA-7.16 (tj 2026-12-16)

- Every `faq` sits on `grain`: the FAQ list is built for a dark block, on cream its closed questions are white on cream.
- A `testimonial` section after `offer_prices` on every page (row 12b).
- Calendar names over 60 characters are shortened by the migration generator with the rule of `clip()` in `src/actions/experience-cms.ts`; the calendar files keep the full name.
