---
id: FA-7.01
title: Strony z sekcji — model treści (`landing_pages`, `landing_sections`, bucket `landing`), trasa `/[destination]/[page]` i renderer sekcji; strona ukryta = 404
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-7.01-landing-pages-model
pr: 226
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 10
owner: tj
---

# FA-7.01 — Strony z sekcji: model treści, trasa i renderer

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/02-data-model.md` + `docs/audit/rebuild-audit-db-aug-2026.md` — schemat
- `docs/design/iceland-2026-12/README.md`, `PAGES.md` (sekcje „Zasady”, „Edytowalność”, „Routing”) — wymagania; makiety w `mockups/` pokazują, jakie typy sekcji muszą się zmieścić w modelu
- `supabase/migrations/20261111000000_add_destination_hubs.sql` + migracja z danymi hubów — **wzór**: RLS tylko odczyt dla `anon`/`authenticated`, zapis przez service role po `requireAdmin()`, CHECK na długości
- `src/app/(hub)/[destination]/page.tsx`, `src/lib/supabase/queries.ts` (`getDestinationHub`, `getPrerenderableHubSlugs`) — obecna trasa hubu, `revalidate = 60`
- `docs/04-open-questions.md` O-07, O-56 — rozstrzygnięte 2026-12-06

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Strony reklamowe/SEO (na start cztery strony Islandii) składa się z listy sekcji w bazie, nie z kodu: każdy tekst, zdjęcie, cena i kolejność to dane. To zadanie tworzy model danych, publiczny odczyt i trasę `/<hub>/<page>` (np. `/iceland/day-trips`) z rendererem, który dla każdego typu sekcji wywołuje komponent. Strona z `visible = false` jest dla świata 404, a admin widzi jej podgląd — dzięki temu każdą stronę można zmergować (= deploy) przed uzupełnieniem treści. Panel edycji to FA-7.02, komponenty sekcji Islandii to FA-7.04+.

## Zakres
- [ ] Odczyt stanu: trasa hubu i jej cache, migracja `destination_hubs` (wzór RLS/CHECK), istniejące buckety (`SELECT id FROM storage.buckets` — wklej), `testimonials`, `guides` (co da się wskazać z sekcji).
- [ ] Migracja: `landing_pages` (hub slug, page slug, SEO title/description, H1, opis hero, galeria hero, CTA, `visible`, `updated_at`; unikalne `(hub_slug, slug)`; CHECK formatu sluga i długości jak w `destination_hubs`) i `landing_sections` (strona, `type`, `position`, `visible`, `background` z zamkniętej listy, eyebrow/H2/podtytuł/treść, zdjęcia, `items jsonb`). RLS: odczyt dla przeglądarki **tylko wierszy widocznych na widocznych stronach**; brak polityk zapisu, odebrane prawa zapisu.
- [ ] Bucket `landing` (publiczny odczyt, zapis tylko service role) — w migracji.
- [ ] Typy zdjęcia w JSON: `{ path, alt, focus }` (focus = object-position) — jedno miejsce definicji.
- [ ] Rejestr typów sekcji w kodzie: `type` → schemat zod dla `items`/pól + komponent. Na start typy techniczne potrzebne do testów (np. `rich_text`); typy Islandii dochodzą w FA-7.04+. Nieznany `type` albo dane niezgodne ze schematem → sekcja pominięta + log, strona się renderuje.
- [ ] Warstwa danych (`queries.ts` lub moduł obok): strona + sekcje po `(hub, slug)`; wariant dla admina (ukryte też).
- [ ] Trasa `src/app/(hub)/[destination]/[page]/page.tsx`: ISR jak hub (`revalidate = 60`), `generateStaticParams` z widocznych stron, metadata (title, description, canonical, `og:url`), 404 dla nieistniejącej/ukrytej; podgląd dla admina (`?preview=1` po `requireAdmin()`, `noindex`, bez cache).
- [ ] Sitemapa: widoczne strony z prawdziwym `lastModified` (`updated_at`).
- [ ] Pusty element nie renderuje się nigdy jako zaślepka (puste pole = brak elementu).
- [ ] `supabase/seed.sql`: jedna przykładowa strona (`/iceland/example`) z jedną sekcją, do testów lokalnych.
- [ ] Regenerowane `database.types.ts`.

## Gotowe, gdy
- [ ] Migracja w `supabase/migrations/` — `ls` + nazwa pliku w raporcie.
- [ ] RLS: test (lub SQL na lokalnym stacku jako `anon`) — widoczna strona czytelna; **ukryta strona i ukryta sekcja niewidoczne dla `anon`** (red proof: wiersz istnieje, odczyt zwraca 0); `INSERT` jako `authenticated` odrzucony (red proof) — wynik wklejony.
- [ ] `curl -s -o /dev/null -w '%{http_code}'` lokalnie: widoczna strona seeda 200, ukryta 404, nieistniejąca 404, ukryta z podglądem admina 200 + `noindex` — wklejone.
- [ ] Test renderera: nieznany `type` i `items` niezgodne ze schematem → sekcja pominięta, strona 200 (red proof).
- [ ] Sitemapa lokalnie zawiera widoczną stronę i nie zawiera ukrytej — fragment wklejony.
- [ ] `/iceland` (hub) bez zmian: `curl` 200 i test hubu zielony.
- [ ] CI na head PR zielone (`check`, `knip`, `db`, `secrets`) — lista wklejona.

## Poza zakresem
- Panel edycji stron i upload zdjęć → FA-7.02.
- Komponenty sekcji Islandii, styl 3D → FA-7.03, FA-7.04+.
- Dane stron Islandii (seed migracją na prod) → FA-7.04, 7.06–7.08.
- Mapa wód i tabela wód → FA-7.05.
- Zmiany w hubie (`destination_hubs`, linki z huba do podstron) → przy publikacji stron.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod (`docs/05-agent-operations.md` §3): PR stoi przed merge, dopóki migracja nie jest na prod.
- Przed utworzeniem bucketu i polityk Storage — pokaż SQL polityk i czekaj na akceptację.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
ls supabase/migrations | tail -3
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/iceland/example
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** O-07 → (b) tabele + panel; treść stron Islandii na prod wchodzi migracją z danymi (seed) ze stroną ukrytą, włącza tj w panelu; numeracja FA-7.xx; publikacja strona po stronie; mniej zadań (wspólne sekcje przy day-trips).
- **2026-12-06, tj (wf-task):** admin preview on a hidden route /<hub>/<page>/preview (FA-1.52 pattern), not ?preview=1 on the cached route; bucket "landing" created by migration with policies (STOP before SQL).
- **2026-12-06, tj:** bucket "landing" public by URL with no SELECT policy (no listing, A); three RESTRICTIVE no-browser-write policies kept; hub_slug FK to destination_hubs, backgrounds cream/grain/salmon_band, section body Markdown via react-markdown without raw HTML — accepted.
- **2026-12-06, tj:** migration first (05 §3, FA-1.63 pattern) — separate PR #227 to main with the two migrations + regenerated `database.types.ts` (the `db` job's types check failed without it); after merge migrate-dev runs, tj dispatches migrate-prod from main; then #226 is rebased on main and marked ready.
- **2026-12-06, tj (wf-review):** accepted. Proven: RLS and Storage red proofs, curl 200/404 matrix, preview route tests (admin 200 + noindex, others 404), renderer skip, sitemap, CI green on 15d4080; migrations applied to prod via #227 + migrate-prod and verified by read; preview screenshots checked by tj. Follow-up for FA-7.02: every save must revalidate CACHE_TAG_LANDING (data cache is 300 s).
