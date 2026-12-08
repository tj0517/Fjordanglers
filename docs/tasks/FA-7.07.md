---
id: FA-7.07
title: `/iceland/trips` — strona zbiorcza + formularz „Get my suggestion” (4 pytania) jako zapytanie, treść startowa migracją (strona ukryta)
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-7.07-iceland-trips
pr: https://github.com/tj0517/Fjordanglers/pull/234
depends_on: [FA-7.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-7.07 — `/iceland/trips` + „Get my suggestion”

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (zwłaszcza 4, 5)
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady”, §1 `/iceland/trips`, „Czego makieta nie rozstrzyga”
- `docs/design/iceland-2026-12/mockups/iceland-trips.html` — **źródło prawdy** treści i kolejności sekcji
- `docs/tasks/FA-7.04.md` — typy sekcji, migracja z danymi, skrypt zdjęć; reużywasz
- `src/app/api/inquiries/route.ts`, agent zapytań (`src/lib/ai/*`) — jak zapytanie wchodzi w lejek i kwalifikację; **gorąca ścieżka**
- `docs/01-architecture.md` §3–4 — zdarzenia
- `docs/04-open-questions.md` O-58 — **blokuje**: pytania formularza i czy zgłoszenie idzie przez agenta AI

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Strona zbiorcza „Fly fishing in Iceland with local guides” jako strona ukryta, gotowa do włączenia: trzy karty tripów prowadzące do day-trips, salmon-day i multi-day, blok „Not sure which trip?” z krótkim formularzem „Get my suggestion”, który tworzy zapytanie w zwykłym lejku (sposób wg O-58), oraz sekcje wspólne z FA-7.04.

## Zakres
- [ ] Odczyt stanu: makieta → sekcje → istniejące typy (raport); jak zapytanie bez oferty przechodzi przez API i agenta.
- [ ] Sekcje wg PAGES §1 z typów z FA-7.04 (karty tripów pełnej szerokości, miesiąc + gatunki, przewodnicy, opinia, kroki, FAQ, pasek CTA, journal).
- [ ] „Get my suggestion”: przycisk `.b3d-cr` otwiera formularz z 4 pytaniami wg O-58; zapis przez istniejącą ścieżkę zapytań z `source`/`trip_type` wg O-58, `page_slug`, `landing_path`; zdarzenie w tej samej transakcji.
- [ ] Migracja z danymi: strona `iceland/trips` (`visible = false`) + sekcje; zaślepki jako puste pola; to samo w `seed.sql`; zdjęcia — do skryptu z FA-7.04.

## Gotowe, gdy
- [ ] Zrzuty (desktop, mobile, podgląd admina) obok plansz makiety — wklejone.
- [ ] Test: „Get my suggestion” tworzy zapytanie z polami wg O-58 i zdarzeniem; brak wymaganego pola odrzucony (red proof); limit/ochrona formularza taka sama jak dla formularza oferty (test lub grep wklejony).
- [ ] Test: zachowanie agenta AI dla zgłoszenia zgodne z O-58 (przechodzi / omija) — dowód.
- [ ] `curl` HTML: zaślepki = 0; ukryta strona bez podglądu = 404.
- [ ] Testy API zapytań i formularza oferty v2 zielone bez zmian asercji.
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Zmiany promptu/reguł agenta zapytań poza tym, czego wymaga O-58.
- Strony docelowe kart → FA-7.04, 7.06, 7.08.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Migracja z danymi na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod.
- Dowód formularza tylko lokalnie z `RESEND_DEV_FAKE=1`; żadnej wysyłki formularza na prod; agent AI w testach na atrapie.
- Zmiana enuma/wartości `source` lub `trip_type` wołanej z RLS — pokaż diff względem baseline przed migracją.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** jak FA-7.04 — treść migracją, strona ukryta. Zablokowane do odpowiedzi na O-58.
- **2026-12-08, tj (O-58 rozstrzygnięte, w prompcie zadania):** cztery pytania: (1) kiedy — miesiąc albo okno dat, (2) ile dni, (3) jakie ryby / styl, (4) doświadczenie; do tego imię i e-mail (wymagane przez API) i opcjonalny kraj wędkarza. Obsługa: (b) kwalifikacja działa, auto-odpowiedź AI nie, zdarzenie pominięcia zapisane; te same reguły co formularz planu z FA-7.08. Domyślnie zgłoszenia „suggestion” rozpoznaje `page_slug = iceland/trips` (bez nowej wartości `source` ani kolumny).
- **2026-12-08, tj (decyzje po odczycie stanu):** (1) A — nowy typ sekcji „Suggestion”; sprawdzenie bez oferty przyjmuje widoczną sekcję `plan_form` LUB `suggestion` na widocznej stronie. Red proof: widoczna strona bez żadnej z nich → 404; ukryta strona z widoczną sekcją suggestion → 404. `plan_form` na multi-day nietknięty (jego testy przechodzą bez edycji asercji). (2) A — wymagane „How many anglers?” → `party_size`. (3) A — 1 day / 2–3 / 4–7 / 7+ → `trip_length`, dokładnie w formacie wartości, który dziś zapisuje formularz v2 (odczytać najpierw; CHECK/enum — zostać w nim); jeśli formaty się nie zgadzają — stop i pokazać. (4) A — istniejący hero z jednym zdjęciem; hero pełnej szerokości → wiersz deferred. (5) B — mały typ „CTA band”: nagłówek, linia, etykieta przycisku, link (te same reguły linku co CTA strony); ukryty, gdy etykieta lub link puste. Domyślne kwoty przyjęte (karta Day trips $1,000 USD jak na day-trips; puste kwoty EUR). Do zapisania jako treść panelu dla tj: „Tell us three things” (pytań jest więcej) i „within 24 hours” (SLA 48 h).
- **2026-12-08 — status review, PR #234.** Built: types `suggestion`, `cta_band`, `blog_cards`; the no-offer check accepts a visible `plan_form` or `suggestion` section on a visible page; migration 20261210000000 (page hidden, 9 sections); seed block; photo script entry. Defaults applied, for tj to confirm (PR "Needs a decision"): required = when, days, anglers, name, e-mail (fish / style and experience optional, as on FA-7.08's plan form); no hero button and no note under the form (neither is in the mockup). Open: screenshots with photos wait for the STOP on the photo upload to local Storage. Local DB: the FA-7.07 seed block was run by hand (no `db reset`); one test inquiry was written for the hidden page during a deliberate red-proof mutation (test e-mail domain, local only).
- **2026-12-08, tj (decyzje po raporcie):** (1) zostaje — wymagane „kiedy” i „ile dni”, ryby/styl i doświadczenie opcjonalne; (2) zostaje — standardowy e-mail z potwierdzeniem przyjęcia zapytania; bez uploadu zdjęć lokalnie — tj ogląda podgląd na prod po merge'u.
- **2026-12-08, tj (wf-review):** accepted, PR #234 at 155c0c9. Proven: CI green (check, db, knip, secrets); route.ts unchanged, no-offer check extended to the suggestion section with the visible-page rule kept (red proofs); CTA band and blog cards hide when empty/unpublished (red proofs); migration data-only, page hidden. Open for tj after merge: migrate-prod, photo upload, panel content ("within 24 hours" vs 48 h SLA, "Tell us three things", Tryggvi, day-trips card price).
