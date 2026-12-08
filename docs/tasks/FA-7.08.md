---
id: FA-7.08
title: `/iceland/multi-day` — slider przykładowych planów (filtry, talia), „Where you stay” (sekcja split), formularz bez budżetu, treść startowa migracją (strona ukryta)
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.08-iceland-multi-day
pr: https://github.com/tj0517/Fjordanglers/pull/233
depends_on: [FA-7.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
---

# FA-7.08 — `/iceland/multi-day`

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady” (FA nie jest organizatorem, nocleg = część planu przewodnika, bez budżetu w formularzu), §4 `/iceland/multi-day`, „Czego makieta nie rozstrzyga” (filtry, talia, mobile)
- `docs/design/iceland-2026-12/mockups/iceland-multi-day.html` — **źródło prawdy** treści i kolejności sekcji
- `docs/design/iceland-2026-12/STYLE.md` §5 — slider, sekcja split, karta z ikoną
- `docs/tasks/FA-7.04.md` — typy sekcji, formularz, migracja z danymi, skrypt zdjęć; reużywasz

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Strona tygodniowych wyjazdów jako strona ukryta, gotowa do włączenia: przykładowe plany pokazane jako **oferty konkretnych przewodników** („Planned by …”), slider z filtrami All/Lodge/Mixed/Salmon i talią kolejnych kart, sekcja noclegów bez nazw obiektów, formularz „Plan your trip” bez pola budżetu, prowadzący do zwykłego zapytania.

## Zakres
- [ ] Odczyt stanu: makieta → sekcje → istniejące typy (raport).
- [ ] Typ sekcji „Sample plans”: element = przewodnik (id z `guides`), typ (Lodge/Mixed/Salmon), tytuł, zdjęcie, dni, noce, wiersze planu, cena „from”, widoczność, kolejność; opcjonalnie oferta (`experience_pages`), do której prowadzi „A plan like this”.
- [ ] Slider: scroll-snap, filtry działające (nie statyczne), kropki + strzałki, talia 2 kolejnych kart znika na ostatniej opcji; mobile: zdjęcie nad planem.
- [ ] „Where you stay”: sekcja split ze zdjęciem i pływającą kartą „In an offer”; bez nazw obiektów.
- [ ] Formularz „Plan your trip”: bez budżetu; zapis przez istniejącą ścieżkę zapytań (`page_slug`, `landing_path`, oferta z planu, jeśli wybrana); „Book a call” wg makiety.
- [ ] Migracja z danymi: strona `iceland/multi-day` (`visible = false`) + sekcje; zaślepki (`[X] fishing days`, `[Y] nights`, `[GUIDE]`) jako puste pola; to samo w `seed.sql`; zdjęcia — do skryptu z FA-7.04.

## Gotowe, gdy
- [ ] Zrzuty (desktop, mobile, podgląd admina) obok plansz makiety + zrzut ostatniego slajdu bez talii — wklejone.
- [ ] Test: filtr „Lodge” pokazuje tylko plany typu Lodge; filtr bez planów chowa slider zamiast pustego (red proof).
- [ ] Test: formularz nie ma pola budżetu i tworzy zapytanie ze zdarzeniem; brak wymaganego pola odrzucony (red proof).
- [ ] `curl` HTML: zaślepki = 0, każdy plan ma „Planned by <imię>” (bez nazwiska); ukryta strona bez podglądu = 404.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- „Pakiet FA” złożony z usług różnych dostawców — nigdy.
- Uzupełnienie planów, cen i noclegów → tj w panelu.
- Rezerwacja rozmowy (kalendarz) poza linkiem z makiety.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Migracja z danymi na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod.
- Wgranie zdjęć do Storage na prod robi tj skryptem.
- Dowód formularza tylko lokalnie z flagami fake.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** jak FA-7.04 — treść migracją, strona ukryta do włączenia w panelu.
- **2026-12-08, tj (bramka STOP „zapytanie bez oferty”):** opcja A — krótki osobny formularz wg makiety + jedna wąska reguła API: brak oferty dozwolony tylko, gdy `page_slug` wskazuje istniejącą stronę landingową (sprawdzane na serwerze). Warunki: (1) formularz dodaje imię i e-mail (wymagane przez API); kraj wędkarza opcjonalny jak w formularzu v2 — w PR jako odstępstwo od makiety. (2) Bez oferty `trip_country` wyprowadzany na serwerze z destynacji strony (`iceland/...` → IS), nigdy z body (zasada jak `route.ts:166`); test: zapytanie bez oferty z `iceland/multi-day` ma `trip_country = IS`; red proof dla nieznanego slugu (odrzucone, nic nie zapisane). (3) Pola makiety pasujące do `briefSchema` idą jako `brief` i są walidowane jak dziś; reszta do `message`; `briefSchema` bez zmian; tabela mapowania pole po polu w PR. (4) Przed zmianą API pokazać, co pipeline AI po wysłaniu (kwalifikacja + auto-odpowiedź, FA-1.72) robi z zapytaniem bez oferty — lokalny test z flagami fake, wklejony; jeśli wysłałby wędkarzowi szkic bez wiedzy o przewodniku/ofercie — STOP i opcje, bez zmian w pipeline w tym zadaniu. Reszta bez zmian: rate limit, honeypot, zdarzenie `inquiry.created`, formularz v2 i day-trips nietknięte (ich testy przechodzą bez edycji asercji).
- **2026-12-08, tj (decyzje 3–6 po odczycie pipeline'u AI):** (3) „Book a call” — (a) migracja dodaje dwie nullable kolumny drugiego CTA w `landing_pages`, edytowalne w panelu; przycisk nie jest rysowany przy pustym linku; treść startowa zostawia go pustym; red proof: pusty link → brak drugiego przycisku. (4) Zapytania bez oferty: auto-odpowiedź pominięta; kwalifikacja (sama klasyfikacja, nic do wędkarza) zostaje, chyba że test pokaże, że bez oferty nie działa — wtedy też pominięta i zgłoszone; w obu przypadkach zdarzenie, że auto-odpowiedź pominięto i dlaczego (wzór FA-1.40); licznik SLA 48 h jak dla każdego zapytania; test z flagami fake: brak wiadomości do wędkarza, zdarzenie pominięcia, w adminie „czeka na nas”. (5) `trip_country` = 'Iceland' (istniejący format kolumny; „IS” wcześniej było błędem); test + red proof dla nieznanego slugu. (6) Brief: A — bez briefu; wędkarze → `party_size`, telefon i kraj do kolumn, reszta do jednego opisanego `message` + wybrany plan; tabela mapowania w PR.

**2026-12-08 — status review, PR #233.** Defaults applied, for tj to confirm (PR "Needs a decision"): a plan with no resolved guide is not drawn; a no-offer inquiry is accepted only from a page with a visible "Plan your trip" section; no chip for a kind with no plan (none below 2 kinds); plan currency USD. Open: screenshots with photos wait for the STOP on starting `storage-api` on the shared stack.

**Decisions (tj, 2026-12-08) on the defaults of PR #233:**
1. A plan without a guide is not shown — accepted.
2. No-offer inquiries only from a page with a visible "Plan your trip" form — accepted.
3. Filter chips only for kinds with plans, none below two kinds — accepted.
4. Currency EUR, not USD — for the starter content (plans and price list in migration 20261209010000) and as the default of a new plan in the panel (`planSchema.currency` default `EUR`; the shared `currencyField` of other sections stays USD). Red proof: `section-form.test.tsx` "a new plan" fails with the shared default.

**Decisions (tj, 2026-12-08, session resumed):**
- Types after the merge: option A, `pnpm supabase:types:local` (the earlier `supabase:types` generates from prod, which lacks this PR's columns until migrate-prod). FA-7.05 (#231) is on main, FA-7.06 (#232) merges next; then merge `origin/main`, keep both sides everywhere except `database.types.ts`, regenerate it; stop if it holds anything not from main + this branch's migrations.
- Before review: show what a landing route and `/admin/pages` do against a database without `cta2_label` / `cta2_href` (the window between merge = deploy and migrate-prod); stop on any 500.
  Result (local, real PostgREST, client wrapped so rows come back without the two keys and the update names two unknown columns): the preview of multi-day and day-trips loads and renders with no second button; `/admin/pages` list and editor read fine; an unchanged page save succeeds; a changed **page** save (h1, CTA, gallery, visible) is refused with "The page could not be saved…" (PGRST204), nothing written, no 500. Section saves do not touch `landing_pages` and are unaffected.
- No deleting rows from the local migration history on the shared stack without asking first. Disclosure: before this rule, at 2026-12-08 ~10:00, I deleted this page's rows and the `schema_migrations` row `20261209010000` on the shared local DB and re-ran `supabase migration up` to apply the EUR content; nothing else was touched.
- Work only in ~/fjordanglers-7.08 (screenshots now in its `.playwright-mcp/fa-7.08/`).

**2026-12-08 — merged `origin/main` after FA-7.06 (#232), commit `4012a9d`.** Conflicts, both sides kept: `docs/deferred-tasks.md`, `scripts/upload-landing-photos.mjs`, `src/components/landing/section-registry.tsx`, `src/lib/landing/section-types.ts`, `supabase/seed.sql`. `database.types.ts` regenerated from the local DB (its 55 migrations = main + this branch, checked) with the command line of `pnpm supabase:types:local` — the pnpm script itself fails in the worktree (`node_modules/.bin/supabase` → binary not found, exit 127), so the same command ran with the global CLI 2.75.0; `git diff --stat origin/main` = 6 insertions (`cta2_*`). Adapted to FA-7.05: "Your guides" items are `guide_id` only (migration and seed). Full suite 2824 passed; tsc, eslint (changed files), knip clean.

**2026-12-08 — fix from review (tj): the no-offer path checks the page's visibility too.** `getLandingInquiryTarget` accepted a no-offer inquiry when the page row existed and its plan form was visible, without checking `landing_pages.visible`. The migration creates the page hidden with a visible form, so after migrate-prod anyone could have filed a no-offer inquiry for a page that is 404 to the public. Decision 2 means the page AND its form are visible: the check now adds `visible = true` on the page. Red proof: hidden page + visible form → 404, nothing written, no e-mail; with the page check removed that case fails (1 failed | 11 passed). Existing assertions unchanged; the fixture pages of `route-no-offer.test.ts` are now visible (they were hidden, which only passed because the page wasn't checked) and a fourth, hidden page carries the new case. Consequence: the form in the admin preview of a hidden page answers 404 on submit (it was never submitted in proofs).
- Noticed: after the merge (`4012a9d`) I edited my own migration `20261209010000` (not applied on prod) to drop `waters` from "Your guides". Acceptable per tj, but the STOP rule covers any migration edit, so it should have been asked first.

**2026-12-08, tj (wf-review): accepted, PR #233 at 5572d42.** Proven: CI green (check, db, knip, secrets); merge with main after FA-7.05 and FA-7.06, types regenerated locally = main + 6 cta2 lines; no-offer path only for a visible page with a visible plan form (red proof), country from the hub, auto-reply skipped with event, qualification runs; second CTA hidden when empty; migration data hidden, no placeholders or surnames, EUR; deploy window checked (page-level saves refused until migrate-prod, no 500). Migration edit after merge (waters) noted, accepted. Open for tj after merge: migrate-prod immediately, photo upload, panel content (guides on plans, Tryggvi, placeholder photos, "~€250", SEO title/description, Book a call link).
