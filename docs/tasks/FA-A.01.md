---
id: FA-A.01
title: Repo na dwie aplikacje — obecna aplikacja w całości do `apps/web`, zero zmian funkcjonalnych
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: chore/fa-a.01-monorepo-apps-web
pr: 261
depends_on: [FA-7.17, FA-S.03]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.01 — Repo na dwie aplikacje: `apps/web`

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/adr/0002-monorepo-shared-data-layer.md` — decyzja: pnpm workspaces + Turborepo, `apps/web`, `apps/admin`, `packages/*`
- `docs/REBUILD_PLAN.md` §8 „Etap 2” — pierwotny opis tego kroku
- `pnpm-workspace.yaml` (dziś tylko ustawienia buildów), `package.json`, `tsconfig.json` (`@/*` → `./src/*`), `vercel.json` (3 crony), `next.config.ts`, `knip.json`, `eslint.config.mjs`, `playwright.config.ts`, `sentry.*.config.ts`, `instrumentation.ts`
- `.github/workflows/ci.yml`, `.github/workflows/deploy-db.yml` — ścieżki do poprawienia
- `docs/05-agent-operations.md` §9 (tory na PC/WSL, `scripts/lane.sh`) — skrypty zakładają dzisiejszy układ katalogów

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Repo dostaje układ, w którym obok obecnej aplikacji może stanąć druga (nowy panel admina) i wspólne
pakiety. W tym zadaniu przenosimy tylko to, co jest: cała obecna aplikacja trafia do `apps/web` i
działa dokładnie tak samo — te same adresy, te same crony, ten sam build. To czysta hydraulika, ale
od niej zależy każde następne zadanie etapu A.

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkownika.

## Zakres
- [ ] Odczyt bieżącego stanu: lista tras z `pnpm build` na `main` zapisana do pliku (wzorzec do porównania), lista otwartych PR-ów dotykających `src/` (do raportu).
- [ ] `git mv` aplikacji do `apps/web` (kod, `public/`, konfiguracje Next, Sentry, Playwright, `vercel.json`); historia plików zachowana.
- [ ] Korzeń: `pnpm-workspace.yaml` z `apps/*` i `packages/*`, `turbo.json` z zadaniami `build`, `lint`, `typecheck`, `test`; skrypty w korzeniu wołają je przez turbo.
- [ ] `supabase/` zostaje w korzeniu repo; ścieżki w skryptach i CI, które na nie wskazują, dalej działają.
- [ ] CI (`ci.yml`) i `knip.json` poprawione na nowe ścieżki; wszystkie dotychczasowe joby (check, knip, db, sync, secrets) zostają i są zielone.
- [ ] `scripts/lane.sh`, `dev.sh` i opis torów w `docs/05-agent-operations.md` §9 zgodne z nowym układem.

## Gotowe, gdy
- [ ] Lista tras z `pnpm build` przed i po jest identyczna — `diff` dwóch plików pusty, wklejony.
- [ ] `git diff --stat -M main...HEAD -- apps/web/src` pokazuje same przeniesienia (rename 100%) poza plikami wypisanymi w raporcie z powodem.
- [ ] CI na head PR zielone — lista jobów wklejona; `db diff --local` pusty.
- [ ] Wdrożenie podglądowe z katalogu `apps/web`: `curl` strony głównej, `/iceland`, jednej strony experience'u, `/admin` (przekierowanie na login), `/api/cron/offer-sla` bez nagłówka (401/403) — kody wklejone i równe tym z produkcji.
- [ ] Po wdrożeniu produkcyjnym (wkleja tj): w Vercelu widać 3 crony z tymi samymi harmonogramami co przed zmianą.
- [ ] `pnpm knip` czysty.

## Poza zakresem
- `packages/db`, `packages/core` → FA-A.02, FA-A.05, FA-A.06.
- `apps/admin` → FA-A.03.
- Jakiekolwiek zmiany w kodzie aplikacji poza ścieżkami importów i konfiguracją.
- Przenoszenie `supabase/` do pakietu (decyzja techniczna niżej).
- `packages/ui`, reguły ESLint granic między pakietami → FA-A.02.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Start dopiero, gdy tj potwierdzi zamrożenie: wszystkie otwarte PR-y dotykające `src/` są zmergowane albo świadomie odłożone (w tym FA-7.10 i FA-7.18, które 17.12 są w `review`). Pokaż listę i czekaj.
- Zmiana „Root Directory” projektu w Vercelu na `apps/web` — robi tj, w chwili merge. Agent nie dotyka ustawień Vercela. Przed merge pokaż dokładną instrukcję (co, gdzie, w jakiej kolejności względem merge) i czekaj.
- Żadnych zmian zmiennych środowiskowych, sekretów ani adresów webhooków.
- Merge do `main` = wdrożenie na produkcję: po merge tj sprawdza żywą ścieżkę (zapytanie → oferta → depozyt) na produkcji; plan cofnięcia (revert + przywrócenie Root Directory) opisany w PR.

## Weryfikacja
```
pnpm install --frozen-lockfile
pnpm turbo run typecheck lint test build
pnpm knip
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-17 · `supabase/` zostaje w korzeniu · `deploy-db.yml` i job `db` w CI wskazują na ten katalog, a bramka migracji na prod jest gorącą ścieżką; przeniesienie nie daje nic nowemu panelowi · odrzucono: `packages/db/supabase` z planu przebudowy.
- 2026-12-17 · Przenosiny jednym PR-em przez `git mv`, bez zmian w treści plików · review ma widzieć same rename'y; każda zmiana treści w tym PR ukryłaby się w 900+ przeniesionych plikach.
- 2026-12-17 · Turborepo zgodnie z ADR-0002, minimalny `turbo.json`.

- 2026-12-18 · Lista tras liczona z buildu w czystym eksporcie `origin/main` (`git archive`) z commitowanym `.env.test` jako `.env.local`, tak jak w CI · `.env.local` w checkoucie wskazuje na produkcję i nie może zasilać buildu · odrzucono: build w checkoucie z nadpisanymi zmiennymi (Next i tak doczytałby resztę z `.env.local`).
- 2026-12-18 · Lista tras = typ + wzorzec trasy z najwyższego poziomu tabeli `next build` plus linia Proxy; bez kolumn Revalidate/Expire i bez rozwiniętych ścieżek z `generateStaticParams` · te ścieżki zależą od danych w lokalnej bazie, nie od układu repo · odrzucono: porównanie całej tabeli z rozwinięciami.
- 2026-12-18 · Narzędzia aplikacji (`cms-content`, `map`, `proofs`, `upload-landing-photos.mjs`) i `data/cms` przeniesione `git mv` do `apps/web/scripts/` i `apps/web/data/cms` (decyzja tj, ten dzień); w korzeniu `scripts/` zostają tylko narzędzia repo: `agent-guard.sh`, `lane.sh`, `db-backup.sh`, `db-baseline.sql`, `vercel-ignore-build.sh` · narzędzia ładują kod aplikacji, czytają `data/cms`, piszą do `public/` i używają jej bibliotek; 53 testy treści biegną z testami aplikacji · odrzucono: osobny zestaw zależności, testów i lintu w korzeniu.
- 2026-12-18 · `data/map` w `apps/web/data/map` · aplikacja czyta katalog wód z dysku (`process.cwd()/data/map`), a na Vercelu katalogiem roboczym będzie `apps/web` · odrzucono: zostawienie w korzeniu i ścieżka `../../data`.
- 2026-12-18 · Lockfile przebudowany ze starego (importer `.` przemianowany na `apps/web`), nie od zera · świeże rozwiązanie podniosło `zod` 4.3.6 → 4.6.5; teraz jedyne nowe pakiety to `turbo@2.11.14` i jego binaria · odrzucono: lockfile wygenerowany od nowa.
- 2026-12-18 · `turbo` 2.11.14 przypięty dokładnie · najnowsze 2.11.15–17 mają 1–3 dni, 2.11.14 — 12 dni · odrzucono: `^2` i najnowszą wersję.
- 2026-12-18 · Pakiet aplikacji nazywa się `@fa/web` (konwencja `@fa/core` z planu); `knip`, `supabase` CLI i skrypty `supabase:*` w korzeniu, bo `supabase/` jest w korzeniu · odrzucono: skrypty typów wołane z `apps/web`.
- 2026-12-18 · Lint kodu poza `apps/` (`whatsapp-bridge`, `.agents`) zostaje: `eslint.config.mjs` w korzeniu jako zadanie `//#lint:repo`, zależność `lint` w turbo; te same 88 ostrzeżeń i 0 błędów co na `main` · odrzucono: utratę lintu tych 8 plików.
- 2026-12-18 · `.gitignore`: `node_modules` i `.next/` bez kotwicy, `out`/`build`/`coverage` także w `apps/*`, plus `.turbo` · bez tego `apps/web/.next` i `apps/web/node_modules` wpadłyby do `git status` · odrzucono: osobny `.gitignore` w `apps/web`.

## Notatki z realizacji
- 2026-12-17, tj: jedno repo, dwa projekty na Vercelu, nowy panel na subdomenie; stary `/admin` działa równolegle.
- 2026-12-18, tj (bramka zamrożenia): #242, #243 (Closer) — merge przed przenosinami; FA-S.03 w torze B wnosi je do main, `git mv` dopiero po jego merge. `db/fa-m.05-migration`, `fix/copy-beyond-nordics` — martwe (zadania skończone, zmiany są w main), bez rebase. `feat/home-redesign-2026-11` — odłożona, nie wchodzi przed przenosinami; jeśli kiedyś, to rebase na `apps/web/src`.
- 2026-12-18, tj: zmiana planu — Closer (SMS) budowany od zera. #242 i #243 odłożone na stałe: bez merge i bez rebase; FA-S.03 porzucone. FA-A.01 nie czeka na nic i rusza z przenosinami od razu.
- 2026-12-18, tj: narzędzia aplikacji do `apps/web/scripts/` (cms-content, map, uploader zdjęć, proofs i wszystko, co ładuje kod aplikacji, czyta `data/cms` albo pisze do `apps/web/public`); w korzeniu `scripts/` tylko narzędzia repo; komendy w docs w nowej formie (`cd apps/web && node scripts/…`); 53 testy treści widoczne w logu CI.
- 2026-12-19, tj: przyjęte po wdrożeniu na produkcję (#261); status domknięty w pierwszym commicie FA-A.02.
