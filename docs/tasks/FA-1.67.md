---
id: FA-1.67
title: Tor jedną komendą — `scripts/lane.sh`: własny worktree, baza, porty i env; testy i obrazki bez portów na sztywno
stage: 1
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: chore/fa-1.67-lanes
pr: 252
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 5
owner: tj
---

# FA-1.67 — Tor jedną komendą

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne; reguła 11 opisuje jeszcze maszynę 8 GB
- `docs/03-conventions.md` — konwencje
- `docs/05-agent-operations.md` §9–10 — środowisko lokalne (dziś tylko Mac/OrbStack), flagi fake
- `docs/tasks/_cms-tory.md` — tabela torów: nazwy, porty, katalogi
- `supabase/config.toml` — porty 544xx, `project_id`, `inspector_port`
- `src/tests/setup.ts`, `.env.test` — testy zawsze ładują `.env.test`, czyli port 54421, także gdy w katalogu działa inna baza
- `next.config.ts` (obrazki z lokalnego Storage, port 54421), `playwright.config.ts` (`localhost:3000`), `src/lib/supabase/guides-active-requires-slug.test.ts` (port 54422) — pozostałe porty na sztywno
- `src/lib/env.ts` — zmienne wymagane na starcie i `EXPERIENCE_V2_ENABLED`
- `.claude/settings.json` (`deny`), `scripts/agent-guard.sh` — agent nie czyta `.env*`
- `docs/deferred-tasks.md` wiersze FA-1.51, FA-1.54, FA-1.56, FA-1.62, FA-1.63, FA-7.08 o worktree i env

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Agent stawia sobie czyste, puste środowisko jedną komendą i pracuje tak, jakby był sam na maszynie:
własny katalog, własna baza z migracji i seeda, własne porty, własny env bez żadnego klucza produkcji.
Kilka torów działa naraz i żaden nie może zepsuć drugiego — ani świadomie, ani przez test, który po
cichu łączy się z cudzą bazą.

## Zakres
- [ ] Odczyt stanu (do raportu): porty na sztywno w `src/`, `next.config.ts`, konfiguracjach i testach; co guard i `deny` blokują przy `.env*`; zajęte porty i działające stacki na PC (`docker ps`, `ss -ltn`), RAM i dysk.
- [ ] `scripts/lane.sh up <A|B|C|D|T> <gałąź>`: worktree z `origin/main`, `pnpm install`, lokalna podmiana `project_id` i portów w `config.toml` (nigdy w commicie), odchudzony `supabase start` ze `storage-api`, `db reset`, env toru. `T` (624xx, 3450) to tor próbny do dowodów tego zadania. Tor już istnieje → użyty ponownie: nowa gałąź z `origin/main` + `db reset`.
- [ ] `scripts/lane.sh status <tor>` (katalog, gałąź, porty, kontenery — do wklejenia w raport) i `down <tor>` (zatrzymuje tylko własny stack).
- [ ] Env toru: URL i klucze z `supabase status` tego stacku, `NEXT_PUBLIC_APP_URL` na porcie toru, atrapy Stripe/Resend z `.env.test`, `RESEND_DEV_FAKE=1`, `EXPERIENCE_V2_ENABLED=true`. Na stdout tylko nazwy zmiennych.
- [ ] Testy, `next/image` w devie i Playwright biorą adres z env toru, a bez niego działają jak dziś (544xx / 3000). Bezpiecznik „tylko localhost” zostaje.
- [ ] Odmowy z komunikatem i kodem 1: niezacommitowane zmiany albo otwarty PR na gałęzi toru; zajęty port; URL inny niż localhost; `.env.local` w katalogu toru; wolny dysk poniżej 20 GB; Docker nie odpowiada.
- [ ] `docs/05-agent-operations.md` §9: podsekcja „PC/WSL2 — tory”, reguła 11 w `CLAUDE.md` rozdzielona na Maca i PC (na PC build obok stacku dozwolony po sprawdzeniu wolnego RAM-u). Wiersze deferred, które to zadanie zamyka, oznaczone.

## Gotowe, gdy
- [ ] Dwa tory (C i T) stoją **jednocześnie**: `lane.sh status` obu wklejone, `curl` strony `/iceland/day-trips/preview` lub `/experiences/seed-backcountry-day-nz` z obu portów = 200.
- [ ] Dowód izolacji: wiersz dodany w bazie T nie istnieje w C; `db reset` w C nie zmienia T; `down C` zostawia kontenery T i domyślny stack.
- [ ] Dowód testów: `pnpm test run` w torze C przechodzi przy **zatrzymanym** domyślnym stacku; ten sam zestaw bez env toru nadal używa 54421 (CI zielone bez zmian w `ci.yml`).
- [ ] Red proofs: każda odmowa z zakresu pokazana (kod wyjścia + komunikat).
- [ ] Po `up` w torze: `git status` czysty, brak `.env.local`, stdout bez wartości zmiennych, a `cat` pliku env nadal zablokowany agentowi.
- [ ] CI na head PR zielone (`check`, `knip`, `db`, `secrets`) — lista wklejona.

## Poza zakresem
- Stripe opcjonalny w `env.ts` → deferred (decyzja tj 22 X 2026). Zrzuty UI w CI → osobne zadanie.
- `.wslconfig`, dysk i RAM na PC → maszyna tj. Tory DCS i HA — nie ruszać ich kontenerów ani portów.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed zmianą `.claude/settings.json`, `scripts/agent-guard.sh` albo `CLAUDE.md` — diff i akceptacja tj.
- Na PC działają cudze stacki: nigdy `supabase stop --all`, `docker stop` cudzego kontenera ani reset domyślnej bazy. Do dowodu z zatrzymanym domyślnym stackiem — zgoda tj.
- Skrypty nie wypisują wartości zmiennych; jeśli do diagnozy potrzebna jest wartość, zatrzymaj się.

## Weryfikacja
```
scripts/lane.sh up T chore/fa-1.67-proof-t; scripts/lane.sh status T
scripts/lane.sh up C chore/fa-1.67-proof-c; scripts/lane.sh status C
docker ps --format '{{.Names}}' | grep supabase_db
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run
```

## Notatki z realizacji
- 2026-10-22 tj: zadanie z /wf-plan po FA-1.63 (cztery rundy o env, cztery restarty WSL 20–21 X). Stripe w `env.ts` bez zmian — generator wkłada atrapy. Próg dysku 20 GB domyślnie.
- 2026-12-15 tj: przepisane na tory równoległe — nowa maszyna pozwala na trzy agenty naraz, a każdy ma działać w swoim czystym, pustym środowisku, odciętym od reszty. `dev-env.sh` i `dev-preflight.sh` z poprzedniej wersji zastępuje jeden `lane.sh`; odmowa przy obcych stackach usunięta, bo tory mają współistnieć.
- 2026-12-15 tj (STOP 1): reguła 11 w `CLAUDE.md` zaakceptowana w pokazanym brzmieniu — Mac / PC, na PC build obok stacku przy co najmniej 8 GiB `available` w `free -g`.
- 2026-12-15 tj (STOP 2): domyślnego stacku **nie zatrzymujemy** — używa go FA-7.11. Dowód testów zamiast „przy zatrzymanym domyślnym stacku”: `pnpm test run` w torze C z zablokowanymi połączeniami na porty 54420–54429 tylko na ten przebieg (tymczasowy preload Node, który rzuca przy takim połączeniu, i wrapper `psql` w PATH, który odmawia tych portów; oba poza repo), plus red proof: jeden test integracyjny z tą samą blokadą bez env toru musi paść na blokadzie, zanim dotrze do domyślnego stacku. To zastępuje sformułowanie kryterium „Gotowe, gdy”.
- 2026-12-15 tj (decyzja o deny): luka „env toru czytelny po ścieżce bezwzględnej” — opcja B ograniczona do katalogów FA: w `~/.claude/settings.json` reguły deny na czytanie `.env*` tylko pod `~/projects/fjordanglers`, `~/projects/fjordanglers-*` i `~/fa-lane-*`, nic na całą maszynę (agenci DCS tworzą własny `.env.local`). Diff do akceptacji przed zapisem, test tylko na atrapach, opis reguły w `docs/05` §9.
- 2026-12-15 tj: odebrane, PR #252; tory, izolacja, testy bez domyślnego stacku i odmowy udowodnione; blokada env: Read udowodniony, cat — niezweryfikowany, wiersz w deferred.
