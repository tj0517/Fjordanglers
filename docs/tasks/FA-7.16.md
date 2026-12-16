---
id: FA-7.16
title: Wgranie 19 stron experience'ów — 2 wzorcowe, potem reszta; wszystkie ukryte, zdjęcia w Storage, Coyhaique archiwizowane
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.16-experience-pages-load
pr: https://github.com/tj0517/Fjordanglers/pull/258
depends_on: [FA-7.12, FA-7.13, FA-7.15]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.16 — Wgranie 19 stron experience'ów

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/05-agent-operations.md` §3 — bramki STOP
- `docs/tasks/_cms-tory.md` — kontrakt i kolejność wejścia na prod
- `docs/tasks/FA-7.15.md`, `data/cms/**`, `scripts/cms-content/**` — gotowa treść i generator
- `docs/tasks/FA-7.13.md` — strona CMS experience'u i przełącznik
- `src/lib/redirects/page-moves.ts`, `docs/tasks/FA-7.09.md` — wzorzec archiwizacji oferty z 301

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Każdy z 19 experience'ów ma w panelu gotową, ukrytą stronę CMS, którą Krzychu może obejrzeć i poprawić.
Publiczna strona nie zmienia się ani trochę, dopóki ktoś nie przełączy jej w panelu.

## Zakres
- [ ] Odczyt bieżącego stanu z prod (do raportu): aktywne oferty, istniejące strony CMS, różnice między dzisiejszą treścią ofert a `data/cms/source/`. Jeśli ktoś w międzyczasie zmienił ofertę — odświeżyć plik generatorem i pokazać różnicę.
- [ ] **Krok 1 — 2 strony wzorcowe** lokalnie, ze zdjęciami: `new-zealand-taupo-tongariro-fly-fishing-guide` (fixed, z cennikiem) i `brown-trout-fishing-mistra-norway-inge` (custom). STOP: tj ogląda zrzuty obok starych stron.
- [ ] **Krok 2 — migracja z danymi** dla 19 stron z plików `data/cms/`, wszystkie ukryte; wspólne sekcje i kalendarze wstawione jako odwołania, nie kopie. Ponowne uruchomienie nie nadpisuje strony zmienionej w panelu.
- [ ] Podglądy podlinkowane w `docs/ops/cms-przeglad-experience.md`.
- [ ] Coyhaique (`fly-fishing-coyhaique-aysen`): archiwizacja oferty i 301 na `/patagonia` mechanizmem `PAGE_MOVES`.

## Gotowe, gdy
- [ ] SQL: 19 stron CMS powiązanych z ofertami, wszystkie ukryte; render każdej bez sekcji pominiętych w logu i bez błędów (lista adresów i kodów).
- [ ] Publiczny HTML 19 ofert przed i po migracji bez różnic w treści (diff wklejony).
- [ ] Red proof: strona poprawiona w panelu, migracja uruchomiona drugi raz → poprawka zostaje.
- [ ] Zrzuty stara/nowa dla 2 stron wzorcowych (desktop + mobile) zaakceptowane przez tj; dla pozostałych 17 zrzut nowej.
- [ ] Coyhaique: `curl` → 301 na `/patagonia` z zachowanym query stringiem, brak w sitemapie i na hubie; jej zapytania otwierają się w panelu.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Przełączanie stron na żywo → tj i Krzychu z panelu, jedna po drugiej, Southland na końcu (najwięcej zapytań: 15 w 90 dni).
- Nowe teksty, zmiany cen, nowe typy sekcji. Usuwanie v1/v2 → FA-7.17.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Po kroku 1: akceptacja tj.
- Zapis na prod wyłącznie migracją z danymi przez `deploy-db.yml`, zatwierdza tj.
- Zdjęcia na prod kopiuje tj skryptem z FA-7.15, **przed** migracją, najpierw z `--dry-run`.
- 301 dla Coyhaique dopiero, gdy `/patagonia` na CMS-ie jest na prod (FA-7.14). Jeśli nie jest, ten punkt czeka, reszta idzie.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run
```

## Notatki z realizacji
- 2026-12-15, tj („Okej” na plan): Coyhaique pomijamy i archiwizujemy; Southland przełączany na końcu.
- 2026-12-16, tj (STOP 1): both model pages approved (desktop + mobile); FAQ on the grain background accepted (the generator had set cream — closed questions were white on cream).
- 2026-12-16, tj, decision 1 = A: the migration creates nothing and passes when none of the 19 offers exist (CI, a fresh database); it fails and writes nothing when some but not all exist. Go-live instructions get a read-only check right after `deploy-db.yml`: CMS pages linked to the 19 offers (expected 19) and how many are visible (expected 0); if either differs, stop there.
- 2026-12-16, tj, decision 2 = A: a calendar name over 60 characters is shortened with the rule of `clip()` in `src/actions/experience-cms.ts` (at a word, with "…").
- 2026-12-16, tj, decision 3 = A: a `testimonial` section on all 19 pages, directly after `offer_prices`, cream, eyebrow and heading as on the Iceland pages; through the generator, MAPPING.md updated. Proof in the lane with an invented testimonial in the lane's database only: Taupo draws it, Mistra draws nothing and logs no error.
- 2026-12-16, tj, decision 4 = A: no fake prices; Taupo's price list is not shown locally.
- 2026-12-16, tj: to `deferred-tasks.md` without fixing — an FAQ set to cream in the panel (check what the panel allows); `price_from_cents` = 100 on prod for Alta (Toni) and Kalix, tj corrects it before those pages are switched.
- 2026-12-16, agent (lane D): PR #258 opened, status review. Step 2 proven in the lane: 19 pages created hidden; second run after panel edits (page, section, shared section, calendar) → 0 created, 19 kept, every edit and count identical; public pages and hubs unchanged by content except Coyhaique; Coyhaique 301 → /patagonia with the query kept. Open for tj: empty photo squares on Berra's and Joakim's option cards (options A/B/C in the PR), then the go-live order in the PR.
- 2026-12-16, tj, decision = A: the empty photo squares on Berra's and Joakim's option cards stay as they are; Krzychu adds a photo per card in the panel before switching those pages on. Task accepted, status done; tj merges and runs the go-live order from PR #258.
