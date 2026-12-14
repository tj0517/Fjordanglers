---
id: FA-7.09
title: Islandzkie oferty v2 → nowe strony Islandii — 301, jedna karta + obszar całej wyspy na /trips, wyjątek profili przewodników, archiwizacja ofert migracją
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-7.09-iceland-offers-to-pages
pr: https://github.com/tj0517/Fjordanglers/pull/247
depends_on: [FA-7.07]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.09 — Islandzkie oferty v2 → nowe strony Islandii

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `src/lib/redirects/page-moves.ts`, `src/proxy.ts` (krok 1b), `src/app/sitemap.ts` — istniejący mechanizm „przeniesionej strony” (FA-7.07: `/iceland` → `/iceland/trips`, tylko póki cel jest widoczny); rozszerzyć go, nie budować drugiego
- `src/app/experiences/[slug]/page.tsx`, `getExperienceRouting` w `src/lib/supabase/queries.ts` — wycofane slugi (`experience_slug_aliases`) → 308
- `src/app/trips/page.tsx`, `exp-page-map-section.tsx`, `exp-page-map-view.tsx` — lista i mapa (obszary `Polygon` już istnieją)
- `src/lib/supabase/landing-queries.ts`, `src/lib/landing/page.ts`, `src/lib/landing/section-types.ts` (`referencedIds`) — odczyt strony `iceland/trips` i to, na których przewodników wskazuje widoczna strona
- `src/app/(public)/guides/[id]/page.tsx` (ok. linii 110–125) — reguła „brak aktywnej oferty → noindex” (FA-1.86, tj D3); blok przewodników w `src/app/sitemap.ts`
- `src/components/layout/footer.tsx` — link „Iceland”
- `docs/design/iceland-2026-12/PAGES.md` — „Zasady”: treść z panelu, nigdy na sztywno w kodzie
- `docs/05-agent-operations.md` §3 (kolejność migracja/kod — tu odwrócona, zob. Zakres) i §5 (format raportu)
- `docs/tasks/_template.md`, `docs/tasks/FA-7.07.md` — format pliku zadania

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Islandię sprzedają już tylko cztery strony zbudowane z sekcji (`/iceland/trips`, `/iceland/day-trips`, `/iceland/salmon-day`, `/iceland/multi-day`). Stare islandzkie oferty v2 znikają ze strony publicznej. Kto trafi na stary adres (reklamy, Google, linki z bloga), dostaje 301 na `/iceland/trips` z nietkniętymi UTM-ami. Islandia nie znika z `/trips`: pokazuje się jako jedna karta i jeden obszar na mapie obejmujący całą wyspę, oba prowadzą do `/iceland/trips`. Przewodnicy obecni na widocznej nowej stronie zachowują indeksowalny profil, nawet bez aktywnej oferty.

## Zakres
- [ ] Odczyt bieżącego stanu (do raportu): islandzkie `experience_pages` na prod (id, slug, status) i ich aliasy w `experience_slug_aliases`; każde miejsce w `src/`, które listuje lub linkuje oferty (`/trips`, strona główna, profile przewodników, blog, „more trips”, sitemap, admin, `/offers/[token]`) i jak filtruje status; czy `seed.sql` ma islandzkie oferty; na których przewodników wskazuje każda widoczna strona. Oczekiwane na prod na 2026-12-14 (sprawdzić, nie ufać): 4 aktywne — `iceland-guided-fly-fishing-reykjavik` (alias `brynjar-arnarsson-iceland-fly-fishing`), `iceland-fly-fishing-andri-fannberg`, `magnus-haukur-iceland-fly-fishing`, `bergur-birgisson-far-away-fishing-iceland`; 1 szkic `private-fly-fishing-days-in-south-iceland-from-reykjavik` (nie ruszać); żadna sekcja stron nie ma niepustego `offer_id`.
- [ ] `PAGE_MOVES`: każdy islandzki `/experiences/<slug>` (4 aktywne + alias) → `/iceland/trips`. Działa niezależnie od statusu oferty; tylko póki `iceland/trips` jest widoczna (istniejąca reguła); query string zachowany.
- [ ] `/trips?country=<Iceland, dowolna wielkość liter>` → 301 na `/iceland/trips`, reszta query stringu zachowana, ta sama reguła widoczności. Inne kraje bez zmian.
- [ ] `/trips` bez filtra kraju: jedna karta „Iceland” w siatce — zdjęcie = pierwszy element `hero_gallery`, tytuł i opis ze strony `iceland/trips` w panelu; żadnej treści na sztywno poza etykietą UI (np. „All of Iceland”). Na mapie: zamiast pinezki obszar obejmujący całą Islandię (uproszczony kontur w `data/`, źródło public domain, np. Natural Earth, źródło zapisane w pliku); klik → `/iceland/trips`. Karta i obszar znikają, gdy strona jest ukryta. Pozycja karty w siatce i zachowanie przy filtrze widoku mapy: propozycja w raporcie.
- [ ] Wyjątek profilu przewodnika (tj 2026-12-14): przewodnik, na którego wskazuje **widoczna** strona z sekcji, liczy się jako „ma ofertę” dla reguły noindex i bloku przewodników w sitemapie — profil indeksowalny, z canonical, w sitemapie. Na takim profilu, tam gdzie lista tripów byłaby pusta, link do widocznych stron, na których przewodnik występuje (tytuły z panelu). Oczekiwani beneficjenci: Andri, Brynjar, Magnús, Ján; Bergur nie jest na żadnej stronie i dostaje noindex — to zamierzone.
- [ ] Stopka „Iceland” → bezpośrednio `/iceland/trips`.
- [ ] Migracja danych: 4 aktywne islandzkie oferty → `status = 'archived'`, po id (nie po kraju); szkic nietknięty. Ten sam stan w `seed.sql`, jeśli ma islandzkie oferty.
- [ ] STOP — przed napisaniem pliku migracji pokazać tj dokładny UPDATE, id i SELECT z prod dowodzący, że to 4 aktywne islandzkie oferty; czekać na zgodę.
- [ ] Kolejność na prod **kod → migracja** (odwrotnie niż §3, tj 2026-12-14): migracja idzie na prod dopiero po wdrożeniu `main` z tym PR, inaczej stare adresy przez chwilę dają 404. Kod musi więc działać poprawnie z ofertami zarówno aktywnymi, jak i zarchiwizowanymi — udowodnić oba stany.

## Gotowe, gdy
- [ ] 5 starych adresów odpowiada 301 → `/iceland/trips`, `?utm_source=x&utm_campaign=y` zachowane — w testach `page-moves` i `curl -sI` na lokalnym `pnpm start`, raz z ofertami aktywnymi, raz zarchiwizowanymi.
- [ ] Czerwony dowód: `iceland/trips` lokalnie `visible = false` → stare adresy i `/trips?country=Iceland` nie przekierowują (200 jak dziś), karta i obszar znikają z `/trips`. Wklejone.
- [ ] `/trips?country=iceland` i `?country=Iceland` → 301 z UTM-ami; `?country=Norway` → 200. `curl -sI` wklejone.
- [ ] Lokalnie po migracji: linki do islandzkich slugów `/experiences/…` w HTML `/trips`, `/` i w `sitemap.xml` = 0; `/trips` ma dokładnie jeden link do `/iceland/trips` z karty. `curl | grep -c` wklejone.
- [ ] Wyjątek przewodnika: przewodnik bez aktywnej oferty, na którego wskazuje widoczna strona → profil bez `noindex`, jest w `sitemap.xml`, linkuje do tej strony; czerwony dowód: ukryć tę stronę lokalnie → profil dostaje `noindex` i wypada z sitemapy. `curl | grep` wklejone dla obu stanów.
- [ ] Zapytanie przypięte do zarchiwizowanej oferty dalej otwiera się w `/admin/inquiries/[id]`, a jego `/offers/[token]` zwraca 200 (lokalnie; test lub `curl`).
- [ ] Zrzuty `/trips` (desktop + mobile) z kartą i obszarem Islandii oraz jednego profilu przewodnika z wyjątku.
- [ ] CI zielone na head commicie PR (`check`, `knip`, `db`, `secrets`) — lista wklejona.

## Poza zakresem
- Treść i ceny nowych stron (konflikty cen „B3”) → panel, tj.
- Pomiary, gclid, JSON-LD na stronach z sekcji → osobne zadanie pomiarów Islandii.
- Usuwanie ofert lub aliasów; zmiany formularzy stron.
- Karty/obszary dla innych krajów (ten sam wzorzec później) → osobne zadanie.
- Przepięcie final URL-i w Google Ads → tj.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed napisaniem pliku migracji: dokładny UPDATE, id i SELECT z prod → zgoda tj.
- Migracja trafia na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent jej nie uruchamia i nie robi `db push`.
- Kolejność na prod: kod → migracja (tj 2026-12-14).

## Bezpieczeństwo
- Cele przekierowań pochodzą wyłącznie z listy `PAGE_MOVES` w kodzie i z bazy, nigdy z żądania — brak open redirect.
- Żadnego wysyłania formularzy w przeglądarce: `src/lib/email.ts` wysyła naprawdę mimo `RESEND_DEV_FAKE`.
- Nigdy nie czytać ani nie kopiować `.env.local` (wskazuje na prod).

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
curl -sI "http://localhost:3000/experiences/iceland-fly-fishing-andri-fannberg?utm_source=x" | head -3
curl -sI "http://localhost:3000/experiences/brynjar-arnarsson-iceland-fly-fishing?utm_source=x" | head -3
curl -sI "http://localhost:3000/trips?country=iceland&utm_source=x" | head -3
curl -s http://localhost:3000/trips | grep -c '/iceland/trips'
curl -s http://localhost:3000/sitemap.xml | grep -E 'experiences/.*iceland|/guides/'
```
Oczekiwane: 301 z `location: /iceland/trips?utm_source=x`; jeden link z karty; brak islandzkiej oferty w sitemapie; przewodnicy z wyjątku na liście. Każdy czerwony dowód pokazuje najpierw stan błędny.
UI: lokalnie `/trips` (desktop + mobile) i jeden profil przewodnika z wyjątku przez Playwright MCP (lub `.fa-proofs/FA-7.09/walk.mjs`), zrzuty do `.playwright-mcp`.

## Notatki z realizacji
- 2026-12-14 — decyzje tj: **D1 (a)** wszystkie stare adresy → `/iceland/trips`; **D2 (a)** jedna karta + obszar całej wyspy na `/trips`; **D3 (b)** archiwizacja ofert migracją w tym PR; wyjątek profili przewodników obecnych na widocznych stronach z sekcji (indeksowalne mimo braku aktywnej oferty).
- 2026-12-14 — STOP (migracja): tj zatwierdza `20261214020000_fa_709_archive_iceland_v2_offers.sql` w zaproponowanej postaci; na prod dopiero po wdrożeniu `main` z tym PR — `deploy-db.yml` uruchamia tj.
- 2026-12-14 — Decyzja 1 (b′) (zmiana z (a) po odkryciu, że oferta `e2e2…e202` jest „aktywną ofertą” w testach `landing-actions.test.ts` (FA-7.04, FA-7.08), które job `db` w CI puszcza na seedzie, i że wskazują na nią sekcje seeda): `seed.sql` bez zmian. Dowód „po migracji” lokalnie = jeden UPDATE tej oferty na `archived` w lokalnej bazie, potem przywrócenie `active` (stack współdzielony z innym agentem, bez `supabase db reset`). Pozycja w `docs/deferred-tasks.md`: seed nadal ma aktywną ofertę Islandii i lokalny `/trips` ją pokazuje.
- 2026-12-14 — Decyzja 2 (b): skrypty `dev-preflight.sh` / `dev-env.sh` nie istnieją (FA-1.67 niezmergowane). Env lokalny: URL-e/klucze z `supabase status -o env`, atrapy z `.env.test`, `RESEND_DEV_FAKE=1`, `EXPERIENCE_V2_ENABLED=true`; nigdy `.env.local`; port 3001; klucze i hosty pokazane tj przed pierwszym `pnpm start`.
- 2026-12-14 — Env (i): tj kopiuje `.env.test` do scratchpada; agent dopisuje przez `>>` tylko lokalne nadpisania (URL i klucze lokalnego stacku z `supabase status -o env`, `NEXT_PUBLIC_APP_URL=http://localhost:3001`, `RESEND_DEV_FAKE=1`, `EXPERIENCE_V2_ENABLED=true`), nie czytając pliku; po starcie potwierdzić, że `NEXT_PUBLIC_SUPABASE_URL` = `http://127.0.0.1:54421`.
- 2026-12-14 — Build (1): `pnpm build` przy działającym współdzielonym stacku (maszyna ma 48 GB RAM); przy braku pamięci stop i zgłoszenie, stacku nie zatrzymywać.
- 2026-12-14 — Zostaje: `/trips` ukrywa 5 przeniesionych ofert, póki `/iceland/trips` jest widoczna (także przed migracją); karta Islandii pierwsza na stronie 1; przy filtrze widoku mapy karta widoczna, póki jakakolwiek część Islandii jest w kadrze.
- 2026-12-14 — Gałąź `fix/iceland-landing-measurement` (inna sesja) zawiera commit zadania `29e8dfcb` — nie ruszać, usuwa go jej właściciel; na tej gałęzi commit odtworzony jako `c17a6e0b`.
- 2026-12-14 — Plik migracji przemianowany na `20261214020000_fa_709_archive_iceland_v2_offers.sql` (treść bez zmian): wersja `20261214000000` jest już zajęta przez `fa_s02_closer_sms` na niezmergowanej gałęzi FA-S.02 (`20261214010000` też), a dwie migracje z tą samą wersją wywróciłyby `db push` tej, która wejdzie druga.
- 2026-12-14 — po review tj: kontur obszaru Islandii na `/trips` zamieniony na Natural Earth 1:50m (453 punkty), notka o źródle w `data/map/iceland-outline.json` zachowana; bez zmian w kodzie.
- 2026-12-14 tj: accepted, PR #247 — redirects (5 offer URLs + /trips?country=Iceland), Iceland card + area, guide-profile exception, archive migration 20261214020000 (to run on prod after deploy via deploy-db.yml)
