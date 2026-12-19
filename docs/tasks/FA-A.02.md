---
id: FA-A.02
title: `packages/db` — klienci Supabase, typy i warstwa danych wspólne dla obu aplikacji
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: chore/fa-a.02-packages-db
depends_on: [FA-A.01]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.02 — `packages/db`: wspólny dostęp do bazy

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (żadnego `.from()` poza warstwą danych)
- `docs/03-conventions.md` — konwencje kodu
- `docs/adr/0002-monorepo-shared-data-layer.md` — `packages/db` jako jedyny pakiet importujący Supabase
- `apps/web/src/lib/supabase/*` — klienci (`client.ts`, `server.ts`, `middleware.ts`), `database.types.ts`, moduły zapytań (`queries.ts`, `landing-*.ts`, `hubs-admin.ts`, `blog-admin.ts`, `testimonials.ts`, `trips-queries.ts`, `map-waters.ts`)
- `apps/web/eslint.config.mjs` — dziś nie ma reguły pilnującej granicy
- job `db` w `.github/workflows/ci.yml` — krok „typy bez dryfu” wskazuje na plik typów

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Nowy panel ma czytać i pisać do tej samej bazy przez ten sam kod co strona, a nie przez kopię.
Klienci Supabase, typy bazy i istniejące moduły zapytań przechodzą do `packages/db`; `apps/web`
importuje je stamtąd. Dla `apps/admin` granica jest od początku twarda: Supabase wolno importować
tylko w `packages/db`.

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkownika.

## Zakres
- [ ] Odczyt bieżącego stanu: lista plików z `.from(` poza `src/lib/supabase` (17.12: m.in. `src/app/admin` 23 pliki, `src/app/api` 10, `src/lib/calendar` 10, `src/lib/inquiries` 7, `src/lib/guide-requests` 7) — liczby do raportu jako punkt wyjścia.
- [ ] Pakiet `@fa/db`: klienci, `database.types.ts`, moduły zapytań przeniesione przez `git mv`; testy tych modułów jadą razem z nimi.
- [ ] `apps/web` importuje z `@fa/db`; alias `@/lib/supabase/*` znika (bez plików-przekaźników).
- [ ] Krok CI „typy bez dryfu” wskazuje na nową ścieżkę pliku typów.
- [ ] Reguła ESLint: import `@supabase/*` poza `packages/db` jest błędem w `apps/admin` i w `packages/*`; w `apps/web` — błąd z jawną listą wyjątków równą liście z pierwszego punktu (lista nie może rosnąć).
- [ ] `docs/deferred-tasks.md`: wpis z listą plików-wyjątków w `apps/web` do sprzątnięcia później.

## Gotowe, gdy
- [ ] `grep -rn "from '@/lib/supabase" apps/web/src` = 0.
- [ ] Lista tras z `pnpm build` w `apps/web` identyczna jak przed zadaniem — `diff` pusty, wklejony.
- [ ] Red proof reguły: celowo dodany import `@supabase/supabase-js` w pliku spoza listy wyjątków → `pnpm lint` kończy się błędem (wynik wklejony), po usunięciu zielono.
- [ ] `pnpm turbo run test` zielone; liczba testów nie mniejsza niż przed zadaniem (obie liczby w raporcie).
- [ ] CI na head PR zielone, w tym „typy bez dryfu”.
- [ ] `pnpm knip` czysty.

## Poza zakresem
- Przepisywanie zapytań z plików-wyjątków do warstwy danych → osobne sprzątanie (deferred).
- Silnik zapytań (`inquiries/`, `events/`, `messages/`, `channels/`) → FA-A.05; AI i link depozytu → FA-A.06.
- Zmiany schematu, RLS, migracje.
- `supabase/` zostaje w korzeniu (FA-A.01).
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Żadnych zmian w bazie i w zmiennych środowiskowych. Jeśli przeniesienie wymaga nowej zmiennej — STOP.
- Merge do `main` = wdrożenie na produkcję strony i starego panelu: w PR opisany plan cofnięcia; po merge tj sprawdza żywą ścieżkę.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
```

## Decyzje techniczne
- 2026-12-17 · Zakres to przeniesienie istniejącej warstwy danych, nie jej dokończenie · pliki z `.from()` poza warstwą to dług starego panelu, który i tak zostanie zastąpiony; twarda granica obowiązuje nowy kod · odrzucono: przepisanie wszystkich wyjątków w tym zadaniu (kilkadziesiąt plików na gorącej ścieżce bez korzyści dla nowego panelu).
- 2026-12-17 · Nazwa pakietu `@fa/db`, zgodnie z planem przebudowy (`@fa/core`).
- 2026-12-19 · Kryterium grepa poszerzone do każdego odwołania `@/lib/supabase` (także `vi.mock`, `await import`, `import('…').Type`, skrypty `proofs`) · sam `from '@/lib/supabase` widzi 319 z blisko 490 odwołań.
- 2026-12-19 · Lista wyjątków ESLint = pliki importujące `@supabase/*` bezpośrednio, nie lista plików z `.from(` · reguła sprawdza importy, a `.from(` idzie przez klientów z `@fa/db`; lista `.from(` trafia tylko do `docs/deferred-tasks.md`.
- 2026-12-19 · Poszerzenie Ignored Build Step z wiersza deferred FA-A.01 należy do tego zadania.

## Notatki z realizacji
