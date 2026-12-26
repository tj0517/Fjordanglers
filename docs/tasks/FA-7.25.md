---
id: FA-7.25
title: Czyste drzewo stron na wzór Islandii i Nowej Zelandii — kopie do usunięcia, Patagonia wyrównana, ukryte strony nordyckie
stage: 7
status: review
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.25-shared-sections
pr: "#357, #358, #359"
depends_on: [FA-7.16, FA-A.31, FA-A.33]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.25 — Clean page tree on the Iceland and New Zealand pattern

Treść zadania poniżej to prompt tj z 2026-12-26, słowo w słowo.

## Context — read before starting
- CLAUDE.md, docs/03-conventions.md, docs/05-agent-operations.md: rules, STOP gates, report format
- docs/tasks/_cms-tory.md: page kinds, shared sections contract, how guides and prices reach a page
- docs/tasks/FA-7.12.md, FA-7.16.md, FA-A.31.md, FA-A.33.md: shared sections, the hidden CMS copies of old trips, pages under a hub
- packages/db/src/shared/landing/section-types.ts, shared-section-types.ts, new-page.ts, types/hub.ts: section types, which of them may be shared, the defaults of a new page
- apps/web/src/components/landing/section-registry.tsx, landing-page-view.tsx, sections/offer-summary-section.tsx, sections/guide-portraits-section.tsx, sections/cta-band-section.tsx, sections/simple-sections.tsx
- apps/web/src/components/destination-hub/hub-sections.tsx: the blocks used by the Nordic hubs
- packages/db/src/shared/redirects/page-moves.ts: how `/iceland` leads to `/iceland/trips` only while that page is visible
- apps/web/scripts/cms-content/: existing tools for loading page content locally and comparing it

Do not guess what isn't in these files. Report missing information instead of inventing it.

### What I already know (read from production and the live site on 2026-12-26; re-check before relying on it)
- Page content lives in the production database (`landing_pages`, `landing_sections`), not in code. The CMS already has shared sections: `landing_shared_sections`, one row used by many pages, edited once in the panel. Use that mechanism; do not build a second one.
- Many of them already exist: "Get my suggestion", "How booking works" (36 uses), "How booking works v2" (4 uses), "One guide, start to finish", "Still not sure which trip fits?", "FAQ", "Guides", "Accommodation". A hidden page `/iceland/pattern` holds a draft set. Compare each with the texts below and reuse it; where they differ, the texts below win.
- `/iceland` answers 301 to `/iceland/trips`. That page is the Iceland hub and carries nearly all the texts below, so with the New Zealand hub it is the visual and textual reference.
- A shared section changes every page that uses it, hidden and public. "How booking works" is also used by `/experiences/fishing-alta-norway-toni` and by the public Finland hub, which must not change here. Check who uses a section before you edit it, and point pages to another shared section instead where needed.
- Group 1, public pages already on the new CMS sections, 26 in total:
  - Hubs: `/iceland/trips`, `/new-zealand`, `/patagonia`
  - Regions, all under `/experiences/`: patagonia-puerto-natales, punta-arenas, tierra-del-fuego, bariloche, north-island, south-island
  - Iceland trips: `/iceland/day-trips`, `/iceland/multi-day`, `/iceland/salmon-day`
  - New Zealand trips, under `/experiences/`: half-and-full-day-trips, multi-day-trips, adventure-days, saltwater-fly-fishing
  - Patagonia trips, under `/patagonia/`: day-trips, multi-day, chinook, sea-run-brown-trout, brown-brook-trout-fly-fishing-patagonia-chile, lake-fly-fishing-boat-puerto-natales, punta-arenas-day-trip, punta-arenas-multi-day, bariloche-day-trips, bariloche-multi-day-trips
- Group 2, Norway, Sweden, Finland: the public hubs use the older hub blocks (`hub_offers`, `hub_season`, `hub_guides` and others). They have 12 active offers: Norway 4, Sweden 5, Finland 3. No page exists under `/norway/`, `/sweden/` or `/finland/` yet.
- Group 3, 18 old trips under `/experiences/` that the public sees on the old template: 3 in New Zealand, 4 in Patagonia, 3 in Norway, 5 in Sweden, 3 in Finland. FA-7.16 loaded a hidden CMS copy of each (`landing_pages.kind = 'experience'`, `visible = false`). These 18 copies are the junk in Pages. Deleting a hidden copy does not change the public old page, which is drawn from the offer.
- The pattern as it looks in Pages today. Iceland: hub, then day-trips, multi-day, salmon-day. New Zealand: hub, then the two island pages, then trip pages such as half-and-full-day-trips and multi-day-trips.
- A hub can have only one page of kind `hub`, so a hidden new version of `/norway` cannot sit beside the public one as a second hub page. Iceland solved this with a page at `/iceland/trips`.
- The duplicate row is the "trust strip" that `offer_summary` draws under the hero and again in the price box.
- The trust list shows at most three items and a rating takes one slot, so on a page with a rating the third point would be cut.
- The price box is hidden on phones; phones only get the bottom bar with price and button. Deleting the row under the photos would remove the three points from phones completely.
- "from" is hard-coded before the amount and the panel's price label repeats it. Seen on `/iceland/day-trips` and `/iceland/salmon-day`.
- `new-page.ts` still gives new pages the old wording of the three points.
- None of the 10 Patagonia trips has a price box today.

## Goal
Iceland and New Zealand are the pattern. Patagonia is brought fully in line with it, and the small gaps on the Iceland and New Zealand pages are closed. Norway, Sweden and Finland get the same architecture as new, hidden pages; the public keeps seeing exactly what it sees there today. Shared sections have identical texts everywhere and are edited in one place. Pages holds only pages that belong to this pattern: the 18 hidden copies of old trips are deleted. The old trips themselves stay public on the old template until I delete them.

## What it should look like
This was agreed with me. Build exactly this; do not add, drop or restyle anything on your own. Use the texts word for word, in English, as written here.

### General rules
- Build each shared section once, so one edit changes every page.
- Do not change URLs, SEO titles, meta descriptions, photos, prices or trip-specific texts.
- Do not invent content. If a section needs information we don't have (for example the season), leave it out and list it in the report.
- If a page has a section that is not in the order below (for example Reviews), do not delete it. Keep it right after the section it follows today and list it in the report.

### 1. Remove the duplicate
The three points (free inquiry, 24 h, deposit) appear twice on trip pages. Keep ONLY the ones inside the price box, under the "Check availability" button. Delete the separate row under the photos.
The price in this box may read "Fromfrom $1,200". It must read "From $1,200 / 2 anglers". Check every price box, including the phone's bottom bar, for the same mistake.
On phones the price box with its three points appears once at the top of the page; the bottom bar stays as it is.

### 2. Pages, types and section order
Three groups, treated differently:
- **Group 1 (26 public pages: Iceland, New Zealand, Patagonia):** updated in place, public straight after release.
- **Group 2 (Norway, Sweden, Finland):** new pages, all hidden. One hub page per country at `/norway/trips`, `/sweden/trips` and `/finland/trips` (type A), with trip pages (type C) directly under it, as in Iceland. The tree is fixed in point 2a; there is no region level. No page is a copy of an old page. Trip-specific texts, photos, prices, seasons and questions come only from what is visible to the public today on that country's hub and trip pages. Not from the hidden copies, not from other fields in the database, not from your own knowledge. Shorten and rearrange if needed, but add no facts; gaps are listed. The shared sections use the texts below. The three public hubs and all public Nordic trips stay as they are now.
- **Group 3 (18 old trips):** their hidden copies are deleted from Pages. The public old pages and the offers behind them stay exactly as they are and are not linked from the new pages.

A) Country hubs: Iceland, New Zealand, Patagonia, and the hidden Norway, Sweden, Finland
1. Choose
2. Not sure which trip? (S1)
3. When to come. If the page has no season content, use "Why a local guide" (S6) instead
4. Who takes you out (S3)
5. Booking (S4)
6. Good to know (S5)
7. Still not sure (S8)
8. Read before you go

B) Region pages: Puerto Natales & Torres del Paine, Punta Arenas, Tierra del Fuego, Bariloche, New Zealand's North Island, New Zealand's South Island
1. Choose
2. Not sure which trip? (S1)
3. When to come
4. Who takes you out (S3)
5. Booking (S4)
6. Good to know (S5)
7. Still not sure (S8)
8. Read before you go

C) Trip pages: the other pages of Group 1, and the hidden Nordic trip pages
1. Price box at the top, with the three points inside it (S2)
2. The trip
3. Choose your trip
4. When to come
5. Where you stay (S7), ONLY for trips marked "multi"
6. Who takes you out (S3)
7. Booking (S4)
8. Good to know (S5)
9. Next step: Send your inquiry
10. More ways to fish

Exception: if the guide's offer already includes accommodation, do NOT add "Where you stay". List these trips in the report.

### 2a. The Nordic pages: 3 hubs and 13 trip pages (approved by me on 2026-12-26)
Each line: address | page | what "Choose your trip" offers | guides | source pages under `/experiences/`. Page names are working titles for the H1 and the hub cards; write H1, SEO title and meta description in the style of the Iceland pages and show them to me in the previews.

Norway, hub `/norway/trips`
- `/norway/mistra-brown-trout` | Trophy Brown Trout on the Mistra | the guided 6-hour session | Inge | brown-trout-fishing-mistra-norway-inge
- `/norway/alta-day-trips` | Alta Day Trips | Atlantic salmon, sea trout on the coast, pink salmon, brown trout and char, sea trout from a kayak, ice fishing | Toni | fishing-alta-norway-toni
- `/norway/sea-fishing` | Sea Fishing | from the shore in Egersund, from a boat in the fjords near Kristiansand | Øystein, Marcin | url-fishing-egersund-norway-oystein, fishing-kristiansand-norway-marcin
- `/norway/pike-perch-belly-boat` | Pike & Perch by Belly Boat | belly boat, motorboat | Marcin | fishing-kristiansand-norway-marcin
- `/norway/multi-day` | Multi-Day Trips ("multi") | wilderness expedition with overnight stays, five-day ice fishing camp | Marcin, Toni | fishing-kristiansand-norway-marcin, fishing-alta-norway-toni

Sweden, hub `/sweden/trips`
- `/sweden/pike-perch-zander` | Pike, Perch & Zander | Stockholm and Lake Mälaren, lakes near Gothenburg, big-pike weeks on Lake Vänern, fishing camp on Mälaren | Berra, Dan, Joakim | berra-mardh-stockholm-boat-fishing, fishing-stockholm-lake-malaren-dan, joakim-aberg-alingsas-fishing
- `/sweden/southern-sweden-fly-fishing` | Fly Fishing in Southern Sweden | sea trout on the coast, pike on the fly, rainbow trout lakes, pike, zander and perch from the boat | the guide of the source page | fly-fishing-southern-sweden-peter
- `/sweden/lapland-day-trips` | Lapland Day Trips | wild salmon, pike | Fredrik | fishing-swedish-lapland-kalix
- `/sweden/lapland-multi-day` | Lapland Wilderness Trips ("multi") | helicopter fishing in the mountains, winter ice fishing expedition | Fredrik | fishing-swedish-lapland-kalix

Finland, hub `/finland/trips`
- `/finland/lapland-day-trips` | Lapland Day Trips | salmon on the Tornio, grayling and trout, big pike on the Kemi, ice fishing | Janne | fishing-finnish-lapland-janne
- `/finland/lapland-multi-day` | Lapland Multi-Day Trips ("multi") | the 3-day and 7-day trips | Janne | fishing-finnish-lapland-janne
- `/finland/pike-perch-zander` | Pike, Perch & Zander | the Gulf of Finland and lakes near Helsinki, Lake Saimaa, live sonar, ice fishing | Tomi, Ville | fishing-gulf-of-finland-tomi, southeast-fishing-finland
- `/finland/sea-trout-gulf-of-finland` | Sea Trout in the Gulf of Finland | sea trout casting in the outer archipelago | Tomi | fishing-gulf-of-finland-tomi

What the public pages leave open. Do not settle these yourself:
- Prices: use a price only where the trip's own public page shows it, with its unit, and only on the card it belongs to. Alta shows "from €1": treat as no price. Dan's and the southern Sweden page say "Price on request", while cards on other trip pages show €950 and €370 per person: use "on request" and list both. Janne's page shows one "from €500" without saying which trip it means: leave it out and list it.
- The southern Sweden guide is called Peter in the text and Piotr on the profile card: the guide card uses the profile, list the difference.
- Old pages hold internal notes about facts that are still open. Never copy them.
- Berra's and Joakim's pages have no questions, and the public Sweden and Finland hubs show no articles today. Use the public hub's questions where they answer for that trip, keep the fixed last question, and leave "Read before you go" out where there is no article.
- "Where you stay" (S7) goes on a "multi" page only if no trip on it includes accommodation. By today's texts the Marcin, Fredrik and Janne trips include it, so expect none of the three Nordic "multi" pages to have it; confirm with the sentence from the page.

### 3. Shared sections (identical on every page that uses them)

S1. NOT SURE WHICH TRIP?
- Small heading: Not sure which trip?
- Heading: Let a local guide pick the trip for you
- Text: Tell us how many days, which fish and when. We pass it to a local guide and send you one suggestion that fits.
- Button: Get my suggestion
- Next to button: 3 questions · about a minute
- Benefit: A reply within 24 hours: Then one trip, chosen by the guide.
- Benefit: Guide, area and price: All in one suggestion.
- Benefit: Free to ask: No obligation.

S2. THREE POINTS (only inside the price box, under "Check availability")
- Free, non-binding inquiry
- Reply within 24 h, personalised offer in a few days
- Deposit only after your guide confirms the date
Replace the old wording ("Inquiry is free and non-binding", "We answer within 24 h, with your personalised offer in a few days").

S3. WHO TAKES YOU OUT (only the guides change)
- Small heading: Who takes you out
- Heading: Independent local guides
- Text: You talk to the guide who takes you out.
- Guide cards: only the guides of this page
- Text under the guides: Each trip is the guide's own offer. Your agreement is with the guide, who is responsible for what it includes. FjordAnglers books it on their behalf as an intermediary.

S4. BOOKING
- Small heading: Booking
- Heading: How booking works
- 01 Today | Tell us the basics | Dates, group size, target fish and experience.
- 02 Within 24 h | Contact | A quick call or message to get the plan right.
- 03 A few days | Your guide's plan | The guide, the waters and the price of the guided days.
- 04 After confirmation | Deposit once confirmed | This is our booking fee. You pay the rest to your guide.

S5. GOOD TO KNOW (questions differ, but the last one is always the same)
- Small heading: Good to know
- Heading: Questions about your fishing trip
- Text: The ones anglers ask us most.
- The page's own questions, unchanged
- Last question: Who is responsible for the trip?
- Answer: Your guide. Each trip is the guide's own offer, and the guide is responsible for what it includes. FjordAnglers acts as an intermediary and books the trip on the guide's behalf. Your offer shows exactly what is included.
Replace any older version of this answer.

S6. WHY A LOCAL GUIDE (only hubs without "When to come")
- Small heading: Why a local guide
- Heading: One guide, start to finish
- The same guide every day: You talk before the trip and fish together.
- Water picked for you: For your dates and the fish you want.
- Built around you: Guided days that fit your trip.

S7. WHERE YOU STAY (only "multi" trips, after "When to come")
- Small heading: Where you stay
- Text: Accommodation is separate. Your guide can recommend where to stay.
- 1. A house by the water: Private and self-catering. Good for groups.
- 2. A cabin or guesthouse: Often with breakfast. Good for couples.
- 3. Or keep your own base: Your guide plans the day around it.
- Text: Accommodation is booked and paid directly with the host. It is not part of the FjordAnglers offer.
- Tick: Booked and paid directly with the host. Your guide can recommend places.
- Example card: A house for four (label: Example)
- Card row: Kitchen, Wi-Fi, washing: Typical
- Card row: Water you fish: Often close by

S8. STILL NOT SURE
- Heading: Still not sure which trip fits?
- Text: Tell us three things and we'll suggest one.
- Button: Get my suggestion (it leads to S1 on the same page)

### 4. Maps
Three SVG maps go on the matching country hubs: Iceland, New Zealand, Patagonia. My brief does not say where on the page they sit. In the previews show each one inside "Choose", under the heading and above the cards, full content width and readable on a phone. I confirm or move them there.
Files, in a folder shared by link:
- iceland-fly-fishing-map.svg: https://drive.google.com/uc?export=download&id=1gDv__dvOk92BMr8yVl9vhVelWFUe64jj
- new-zealand-fly-fishing-map.svg: https://drive.google.com/uc?export=download&id=1ycVgKdRFRKEUCVwnhHC1p08kShtkEWsL
- patagonia-fly-fishing-regions-map.svg: https://drive.google.com/uc?export=download&id=1LNV4k1ddHX25xFKEq5h5PRtVZ3R8z8bn

## Scope
Phase 1: list and page plan, no changes
- [ ] Read the current state from production (SELECT only): every page, its sections in order, visible or hidden, shared or own, its guides, and who uses each shared section.
- [ ] Table for Group 1: page | type A, B or C | what is missing | sections outside the order | "multi" yes or no | accommodation included yes or no, with the sentence that says so.
- [ ] Decide "multi" from the page itself (its title, address or offer says multi-day). Put every unclear case on a separate list and ask me.
- [ ] For each of the 16 Nordic pages in point 2a: what will fill each section, from which public page, and what is missing. The tree itself is decided; if a page cannot be built from the public text, say so instead of changing the tree.
- [ ] Clean-up list: every page in Pages that does not belong to the pattern, with country, title, hidden or public, and what visitors see after it is gone. I have already approved deleting the 18 hidden copies. Anything else you find goes on a separate list for my decision. `/iceland/pattern` stays.
- [ ] STOP — show me the table, the gaps on the Nordic pages, the clean-up list and your open product questions before you change anything.

Phase 2: components and previews
- [ ] S1, S4, S6, S7 and S8 as shared sections, reusing the existing ones. S3 and S5: the fixed texts, and in S5 the last question, come from one place while guides and questions stay per page. S2: the three points come from one place for every price box. Pick the mechanism and record it.
- [ ] Price box: the row under the photos removed, all three points always shown (a rating never pushes one out and is not deleted), "From" exactly once, the box present on phones.
- [ ] New pages created in the panel start with the new sections and wording.
- [ ] A trip without a price box gets one only if its price is already on that page or in its offer. No known price: leave the price out and list the page.
- [ ] Existing sections play these roles where they fit: `salmon_weeks` or `hub_season` counts as "When to come", `plan_form` counts as "Next step". Never show two sections in the same role.
- [ ] Maps: download, check the files for scripts, event handlers and external references, remove any, and check that the lettering displays correctly when embedded. Give each a plain alt text.
- [ ] Load the current production content of the preview pages into your local database and build: A `/new-zealand` and `/patagonia` with their maps, and `/iceland/trips` with its map; B `/experiences/bariloche`; C `/patagonia/multi-day` and `/iceland/day-trips`; and for the Nordic pattern the hidden `/norway/trips` and `/norway/sea-fishing`.
- [ ] STOP — live preview of these pages on desktop and phone width. Wait for my OK before touching the rest.

Phase 3: the rest
- [ ] Apply to the remaining Group 1 pages and build the remaining hidden Nordic pages from point 2a.
- [ ] Register `/norway`, `/sweden` and `/finland` in the existing page-moves list, so that each leads to its new hub only once I publish that hub in the panel. Until then the old hub is served, as with Iceland.
- [ ] Content changes reach production only as a data migration. Krzychu edits pages in the panel in the meantime, so the migration must change a section only if it still holds the content you read, and otherwise stop and name the page. It must be safe to run twice, and new Nordic pages are created with `visible = false`.
- [ ] Keep the previous content of every changed section in a form that lets us restore it, and describe how.
- [ ] Check every page on desktop and mobile: right order, no repeated section, no old text, working buttons.
- [ ] STOP — before merge: tell me in plain words what changes for visitors, the order of migration and code, and how to undo it. I run the production migration.
- [ ] Delete the 18 hidden copies in the same data migration. Match them by offer, only while they are still hidden and of kind `experience`; if one has been published in the meantime, skip it and name it. Before that, check that nothing links to them and save their full content, including waters on the map, to a file outside the public repo, so they can be restored. Leave offers, prices, guides, reviews, inquiries and photos in storage untouched, and shared sections used by other pages in place.
- [ ] `/experiences/fishing-alta-norway-toni` is a moved old page too, but it is public. Do not delete it here: visitors would fall back to the old template. List it as the next one to remove once Norway's new pages are published.
- [ ] docs/tasks/FA-7.17.md assumes that every active offer has a live CMS page. After this clean-up that is no longer the plan: record it in docs/deferred-tasks.md.

## Acceptance criteria
- [ ] An automated check renders all Group 1 pages and all new Nordic pages and confirms, per type, the order above, no section role twice, and S1 to S8 texts equal to this prompt character for character. Show it failing on a page with a swapped order and on one with an old text.
- [ ] Editing S4 once in the local panel changes a hub, a region page and a trip page.
- [ ] No checked page contains "Fromfrom" or "from from" in its visible text, or the old wording of the three points; each price box shows the three points exactly once.
- [ ] Before and after comparison for Group 1: URL, SEO title, meta description, photos, prices, trip-specific texts and FAQ questions other than the last are identical. Paste the summary and every exception.
- [ ] The public hubs `/norway`, `/sweden`, `/finland`, the 18 old trips and `/experiences/fishing-alta-norway-toni` show the same content before and after. The only allowed difference is the price box fix from point 1 on the Alta page, because it uses the same component.
- [ ] Exactly the 16 Nordic pages from point 2a exist, at those addresses. For every one of them: the public address answers 404, it is absent from the sitemap, and the admin preview shows it. After publishing `/norway/trips` in the local panel, `/norway` leads to it; after hiding it, the old hub is back.
- [ ] For each Nordic page a source list: the public address every trip-specific text, photo and price came from. Nothing without a public source.
- [ ] After the migration on the local copy of production content, Pages lists only the Group 1 pages, the new Nordic pages, the three current Nordic hubs, `/iceland/pattern` and the Alta page. The 18 old public addresses show the same content before and after. Running the migration twice changes nothing.
- [ ] Every "Get my suggestion" and "Check availability" button opens its form on desktop and at 390 px width.
- [ ] S7 is on every "multi" trip without included accommodation and on no other page.

## Out of scope
- Updating, redesigning or deleting the 18 old public trips or their offers, and removing the old templates and editor: FA-7.17.
- Publishing any Nordic page. I do that in the panel.
- The inquiry forms' own questions and texts, including "Free and non-binding" inside the form.
- Changing the address of an existing page, new countries, new guides, new photos, new prices.
- The screenshot in the same Drive folder about unlocking URL changes: a separate topic.
- Content mistakes you find. List them, do not fix them. Known so far: the Alta trip shows "from €1" on `/norway` (do not carry that price into a new page, list it as missing), and Nordic hub FAQs promise an answer in two business days while the new texts say 24 hours.
If anything on this list blocks progress, stop and ask.

## Bramki STOP
- Faza 1: lista i plan stron — **zaakceptowane przez tj 2026-12-26**
- Faza 2: żywy podgląd na komputerze i telefonie
- Faza 3: przed merge — co się zmienia dla odwiedzających, kolejność migracja/kod, jak cofnąć; migrację na produkcji puszcza tj przez `deploy-db.yml`

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test
```

## Notatki z realizacji

### Odpowiedzi tj, 2026-12-26
- Strona wycieczki bez znanej ceny: ramka z napisem „Price on request”, przycisk i trzy punkty.
- „Where you stay” (S7) tylko na stronach, które na pewno są wielodniowe: `/iceland/multi-day`, `/experiences/multi-day-trips`, `/patagonia/multi-day`, `/patagonia/punta-arenas-multi-day`, `/patagonia/bariloche-multi-day-trips`. Nie na salmon-day, chinook, sea-run, adventure-days.
- Dwie sekcje sezonu (Tierra del Fuego, punta-arenas-day-trip): zostaje wybór miesiąca.
- „One guide, start to finish” na 4 stronach wielodniowych: sekcja zostaje na swoim miejscu, z krótkim tekstem wspólnym (S6).
- `/patagonia`: „When to come” z kalendarzem Patagonii zamiast „Why a local guide”.
- Przycisk w ramce: na stronach wielodniowych „Plan your trip” (formularz planowania), na pozostałych „Check availability”.
- Lista stron, braków i 18 kopii do usunięcia: OK, budować podgląd.

### Mapy na hubach, tj 2026-12-26 (po podglądzie)

Zastępuje wcześniejszy zapis o rozmiarze map (pełna szerokość). Komputer: w „Choose” dwie kolumny, po lewej nagłówek i tekst, po prawej mapa, najwyżej 480 px wysokości, z zachowanymi proporcjami i bez przycinania; karty od razu pod spodem, na pełną szerokość. Telefon: nagłówek, mapa na szerokość treści, karty. Kliknięcie otwiera pełny plik SVG. Tak samo na `/new-zealand`, `/patagonia` i `/iceland/trips`.

### Po podglądzie 8 stron, tj 2026-12-26

- Mapy: zatwierdzone. Na komputerze nagłówek wyśrodkowany w pionie obok mapy, bez dodatkowego tekstu. Małe miesiące na mapie Patagonii zostają.
- Układ 8 stron: zatwierdzony, reszta fazy 3 może iść.
- „No payment until your guide confirms the date.” znika spod ramki ceny na `/iceland/day-trips` i `/iceland/salmon-day` — wyjątek od „nie zmieniaj tekstów wycieczki”, do listy przed/po.
- Karty przewodników na nowych stronach nordyckich: imię jak na stronach publicznych („Marcin”, nie „Go”). Profil przewodnika bez zmian.
- Brak „How do I book” na hubach Norwegii, Szwecji i Finlandii jest w porządku (stare odpowiedzi obiecują dwa dni robocze).
- `/patagonia/bariloche-day-trips` i `/patagonia/bariloche-multi-day-trips`: podpiąć istniejący kalendarz Bariloche (listopad–maj) — wyjątek, do listy przed/po.

### Decyzje techniczne

- 2026-12-26 · S1, S4, S6, S7, S8 to odwołania do istniejących sekcji wspólnych · jedna edycja zmienia wszystkie strony · odrzucone: kopie na stronach.
- 2026-12-26 · S3 i S5: wspólne teksty, a strona dokłada własną listę (przewodnicy, pytania), rysowaną przed wspólną · migracja `20261226200000` rozluźnia CHECK tylko dla `guide_portraits` i `faq` · odrzucone: teksty w kodzie (Krzychu nie mógłby ich zmienić).
- 2026-12-26 · S2 to stała w kodzie ramki ceny, pola `promises` i `price_label` znikają ze schematu · nie da się ich rozjechać ani zdublować „From” · odrzucone: sekcja wspólna dla trzech linijek.
- 2026-12-26 · Ramka ceny jest w HTML raz: na telefonie pierwsza, od `md` w bocznej kolumnie · odrzucone: dwie kopie pokazywane zależnie od szerokości.
- 2026-12-26 · Oferta bez ceny nie kasuje ceny wpisanej w ramce · potrzebne dla half-and-full-day-trips, której cena jest tylko na karcie · odrzucone: wpis ceny do oferty (dane ofert są poza zakresem).
- 2026-12-26 · Mapy jako pliki w `public/maps`, `<Image unoptimized>`, przypisane do adresu strony w `hub-maps.ts` · bucket nie przyjmuje SVG · odrzucone: SVG wklejony w HTML.
- 2026-12-26 · Migracja treści powstaje ze skryptu `apps/web/scripts/page-tree` · porównuje md5 każdej sekcji z odczytem, zmieniona strona zatrzymuje całość z nazwą, znacznik w `audit_log` sprawia, że drugi przebieg nic nie robi · odrzucone: ręcznie pisany SQL.
- 2026-12-26 · Strony norweskie dostają własne kalendarze sezonu, złożone z miesięcy podanych na publicznych stronach · istniejące kalendarze opisują pojedyncze stare wyprawy.
- 2026-12-26 · Karta przewodnika ma pole „Name on the page” · profile Marcina, Janne i Ville zaczynają się od nazwy firmy · odrzucone: zmiana profilu (zakaz tj), imiona zaszyte w kodzie.
- 2026-12-26 · „Plan your trip” prowadzi do `#ask`, a na stronie bez formularza planowania do `#zapytanie` · odrzucone: dokładanie formularza na strony, które go nie mają.
- 2026-12-26 · Karty „More ways to fish” na stronach regionów powstają z kart ich regionu, bez karty samej strony · żadnych nowych tekstów.
- 2026-12-26 · Pusta sekcja przewodników na `/experiences/multi-day-trips` usunięta · nic nie rysowała, zostaje ta z przewodnikami.
- 2026-12-26 · Migracja treści zapisuje tylko pola, które się zmieniają · repo jest publiczne, a część sekcji jest ukryta · odrzucone: całe sekcje.
- 2026-12-26 · Cofnięcie: `apps/web/scripts/page-tree/restore.sql`, kopiowany do nowej migracji · czyta kopie z `audit_log`, pomija i wymienia strony edytowane później · odrzucone: zrzut treści w repo.
- 2026-12-26 · `check.mjs` pilnuje kolejności sekcji i tekstów S1–S8 na gotowych stronach, z własną kopią wzorca · odrzucone: sprawdzanie samego planu, bo powtarzałoby jego błędy.
- 2026-12-26 · Karta w podglądzie otwiera podgląd swojej strony; przy podpisanym linku przez panel (`/pages/preview?path=`), który wystawia nowy link · podpis działa na jedną stronę · odrzucone: podpis na cały kraj.
- 2026-12-26 · Trzy przekierowania nordyckich hubów mają `pending`, a stopka i okruszki prowadzą na `/norway`, `/sweden`, `/finland` · nowe huby są ukryte i dawałyby 404 · do zdjęcia po publikacji (wpis w deferred).
- 2026-12-26 · Cała migracja treści działa tylko na bazie, która ma strony zrobione w panelu · CI i bazy deweloperskie zostają bez zmian, a ich testy nie zależą od treści produkcji · odrzucone: wstawianie stron nordyckich wszędzie.
- 2026-12-26 · Zdjęcia przejrzane jedno po drugim: na `/finland/sea-trout-gulf-of-finland` stara oferta opisuje szczupaka jako „Sea trout casting”, więc strona dostała troć z tej samej oferty; karta „Ice fishing” dostała zdjęcie z lodu; podpis „Saithe” zastąpiony neutralnym.
- 2026-12-26 · tj: sekcja z mapą wyglądała źle, lewa strona pusta · mapa i duży nagłówek w jednym panelu na całą szerokość, w kolorze morza z mapy, do 460 px; na telefonie nagłówek nad mapą · odrzucone: mapa obok kart, bo na Islandii zostaje dziura.
- 2026-12-26 · Trzy PR-y: migracja schematu, kod, migracja treści · stary kod nie narysuje nowej treści, a nowy kod rysuje starą (30 z 30 publicznych stron 200) · odrzucone: jeden PR, bo kolejność wdrożenia zależałaby od szczęścia.
