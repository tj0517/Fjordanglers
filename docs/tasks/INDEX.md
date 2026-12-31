# Tasks — board

Status legend: todo · in_progress · review · done · dropped · blocked. Edit this file in
the same PR that changes a task's status. Stage descriptions: `docs/REBUILD_PLAN.md` §8.

## Stage 0 — stop the bleeding (target: first week of September)

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-0.01 | Strona potwierdzenia po depozycie (`/inquiry-confirmed` → 404) | S | sonnet | done | — |
| FA-0.02 | Redirect zalogowanych `/login` → `/dashboard` zamiast `/account` | S | sonnet | done | — |
| FA-0.03 | Cron `sync-google-ads` odpowiada na GET | S | sonnet | done | — |
| FA-0.04 | `AI_AUTO_REPLY_ENABLED` jako enum, nie `coerce.boolean` | S | sonnet | done | — |
| FA-0.05 | Jedna ścieżka tworzenia zapytania — `source` + UTM; usunięcie `/plan-your-trip` | M | sonnet | done | FA-1.06 |
| FA-0.06 | `requireAdmin()` we wszystkich mutujących akcjach | M | sonnet | done | — |
| FA-0.07 | Naprawa migracji `20260815_fix_nz_species_casing.sql` (1 bajt) | S | sonnet | done | — |
| FA-0.08 | `pg_dump` produkcji + procedura backupu w README | S | sonnet | done | — |
| FA-0.09 | Sekrety poza `settings.local.json`, rotacja tokenu GitHub (O-11) | S | — (człowiek) | done | — |
| FA-0.10 | Google Ads sync — martwy/zły token (cron 500 mimo naprawionego routingu) | S | sonnet | done | — |
| FA-0.11 | Cena mówi prawdę — jeden `formatPrice` z `currency` strony i jednostką ceny (audyt lejka 5 IX) | S | sonnet | done | — |
| FA-0.12 | Strona mówi o swoim regionie — stopka, `/trips` per kraj, cross-sell po kraju, tytuł bez podwójnego sufiksu | M | sonnet | done | — |
| FA-0.13 | `estimateLeadValue(location)` — wartość konwersji per destynacja | S | sonnet | done | FA-0.12 |
| FA-0.14 | Strony hub destynacji — `/patagonia`, `/iceland`, `/new-zealand` na jednej trasie dynamicznej | M | sonnet | done | FA-0.11, FA-0.12 |
| FA-0.15 | Własna telemetria lejka bez cookies — `web_events` + widok `web_funnel_daily` (wyciągnięte z etapu 5) | M | sonnet | done | — |
| FA-0.16 | SLA 48 h — data w auto-mailu, licznik i alarm w adminie, `lost_reason_code` jako lista | M | sonnet | done | — |
| FA-0.17 | Copy przestaje obiecywać wyłącznie Skandynawię | M | sonnet | done | FA-0.12 |
| FA-0.18 | `inquiries.trip_country` faktycznie zapisywane — dziś nic go nie ustawia | S | sonnet | done | — |
| FA-0.19 | Hub prowizji ustawia `external_offer_sent` — licznik SLA bez fałszywych pozytywów | S | sonnet | done | FA-0.16 |
| FA-0.20 | Martwy status `pending_fa_review` — default kolumny łamie własny constraint tabeli | S | sonnet | done | — |
| FA-0.21 | Testy integracyjne piszą do produkcji — `.env.test` i bezpiecznik w `vitest.config.ts` | S | sonnet | done | — |
| FA-0.22 | Build nie zależy od Google Fonts — Fraunces + DM Sans self-hosted przez `next/font/local` | S | sonnet | done | — |

## Stage 1 — one place for the conversation + schema tells the truth

Branch `stage-1`, Supabase preview branch, **one `db push` at the end** — `REBUILD_PLAN.md` §8 Etap 1.

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-1.01 | Baseline: `db pull` produkcji, archiwizacja 61 migracji, pogodzenie historii (`migration repair`) | L | opus | done | FA-0.08 |
| FA-1.02 | `drop_marketplace_leftovers` — schemat `archive` + martwe tabele `public` bez danych | M | opus | done | FA-1.01 |
| FA-1.03 | Maszyna stanów §4 + `inquiry_events` + `transition()` — statusy „na kogo czekamy" (przepisane 16 IX) | L | opus | done | FA-1.01 |
| FA-1.04 | `inquiries.qualified` z agenta + korekta ręczna + `unknown` dla starych (emituje `inquiry.qualified_set`) | M | sonnet | done | FA-1.03 |
| FA-1.05 | Backfill zdarzeń historycznych do `inquiry_events` — tylko ze źródeł, które audyt prod pokaże jako wiarygodne (`messages`, `deposit_paid_at`, `created_at`; `offer_sent_at` warunkowo) | L | opus | done | FA-1.03, FA-1.12 |
| FA-1.06 | Typy mówią prawdę — regeneracja z baseline + usunięcie zapytań do tabel w `archive`. Raport rozbity na dwa PR-y: #11 (kod + raport) i `docs/fa-1.06-tail` (uzupełnienie D4, checklista po deployu, `FA-1.09.md`, reguła §8) — `fa-review` czyta oba | L | opus | done | FA-1.01 |
| FA-1.07 | Wycięcie martwego kodu — paczka 1: `knip` w repo, actions + lib + webhooki, resztki Stripe Connect | M | sonnet | done | FA-1.06, FA-1.12 |
| FA-1.08 | Wycięcie martwego kodu — paczka 2: komponenty i trasy, lint do zera, `knip`+`lint` blokują w CI (trudność podniesiona do L po decyzji o pełnym zerze lintu; model Opus zatwierdzony przez tj 20 IX) | L | opus | done | FA-1.07 |
| FA-1.09 | Gorące akcje na `experience_pages` — tytuł, slug, kraj, cena i przewodnik wyprawy z `experience_page_id`, fallback `trip_id` (zawężone 5 IX: legacy edytor usunięty w FA-1.06); fallback depozytu `sendDepositLink` tylko EUR | M | sonnet | done | FA-1.06 |
| FA-1.10 | Tymczasowy przegląd tygodniowy `/admin/weekly` (8 liczb, do wyrzucenia w etapie 6); domyka kryteria 1 i 4 FA-1.04 | M | sonnet | done | FA-1.04, FA-1.05 |
| FA-1.11 | CI: typecheck/lint/test/build, migracje na czysto, typy bez dryfu, `stage-1` zawiera `main` | M | sonnet | done | FA-1.01 |
| FA-1.12 | `messages` — jeden wątek na zapytanie; e-mail w obie strony z karty; `offers` z opcjami; link Stripe z aplikacji | L | opus | done | FA-1.03 |
| FA-1.13 | WhatsApp w obie strony (Meta Cloud API, szablony 24 h) + adapter Instagram bez kluczy | L | opus | dropped | FA-1.12 |
| FA-1.14 | Agent w wątku — instalacja: „zaproponuj” w kompozytorze, loader `docs/knowledge/`, prompt-zaślepka, auto-wysyłka off (zawężone 21 IX: treść i logika → FA-1.17) | M | sonnet | done | FA-1.12 |
| FA-1.15 | Panel admina czytelny — design system na shadcn/ui w barwach FA; lista zapytań, karta wg etapów flow, `/admin/weekly` | L | opus | done | FA-1.10, FA-1.12, FA-1.13 (kod w stage-1; kryterium E2E czeka na O-16), FA-1.14 |
| FA-1.16 | Domknięcie pętli depozytu — endpoint webhooka w Stripe, sesje `payment_link`, atomowa idempotencja | M | sonnet | done | FA-1.12 |
| FA-1.17 | Treść agenta cz. 1 — graf, instrukcje, ton, NZ przez panel; ocena na 3 wątkach na prod (przepisane 22 IX: wiedza w bazie) | M | — (człowiek) | done | FA-1.21, FA-1.22, FA-1.23, FA-1.24 |
| FA-1.21 | Agent wie, do kogo i na jakim etapie pisze — adresat, kanał, status w prompcie; strony wątku podpisane | M | sonnet | done | FA-1.14 |
| FA-1.22 | Baza wiedzy agenta w bazie — tabela `agent_knowledge`, reguły, RLS tylko admin | L | opus | done | FA-1.14 |
| FA-1.23 | Agent czyta wiedzę i instrukcje z bazy; `docs/knowledge/` znika | M | sonnet | done | FA-1.21, FA-1.22 |
| FA-1.24 | Panel `/admin/knowledge` — lista, edycja, wyłączanie, braki, odnośnik z karty przewodnika | M | sonnet | done | FA-1.22, FA-1.15, FA-1.23 |
| FA-1.25 | Stary agent bez rund — tylko klasyfikacja; bez `AgentToggle` | M | sonnet | done | FA-1.14 |
| FA-1.26 | Treść agenta cz. 2 — IS, NO, wszyscy aktywni przewodnicy | M | — (człowiek) | done | FA-1.17 |
| FA-1.27 | Hybrydowa auto-wysyłka do klienta — sędzia ≥ 0.9, stany „nigdy auto”, tylko e-mail | L | opus | done | FA-1.23, FA-1.25 |
| FA-1.28 | Kwota depozytu w danych — grosze + waluta opcji + kurs do EUR zamrożony; pole kwoty na karcie z podpowiedzią 20% (bloker: ścieżka depozytu zepsuta na prod od 19 IX) | L | opus | done | — |
| FA-1.29 | Link depozytu działa — „czeka na płatność” dopiero po linku, jeden aktywny link, link widoczny na karcie, pętla 4242 lokalnie | L | opus | done | FA-1.28 |
| FA-1.30 | Wiadomość z linkiem depozytu — nazwa i opis wyprawy w Stripe; szkic od agenta AI, kwotę i link wstawia kod | M | sonnet | done | FA-1.29 |
| FA-1.31 | Panel admina reaguje — stan ładowania przy nawigacji, „trwa” i blokada podwójnego kliknięcia na wszystkich akcjach | M | sonnet | done | FA-1.29 |
| FA-1.32 | Wygląd karty zapytania — nagłówek, zakładki, „Offer & payment”; przycisk AI tylko gdy AI działa | L | opus | done | FA-1.31 + makieta (O-24) |
| FA-1.33 | Karta zapytania — zakładki natychmiast i jako pigułki; Overview nie wychodzi poza ekran | S | sonnet | done | FA-1.32 |
| FA-1.34 | Agent pisze pierwszą odpowiedź na zapytanie z formularza — pusty wątek nie blokuje „Zaproponuj” | S | sonnet | done | — |
| FA-1.35 | Jedna definicja faktów dla wykresów — booking = `deposit_paid_at`, prowizja z helpera; `/admin/finances` bez statusów sprzed FA-1.03, `/admin/pipeline` na helperze | M | sonnet | done (PR #116) | — |
| FA-1.36 | Lista braków w danych — `/admin/data-gaps` (wpłata bez daty/kwoty, oferta bez daty, przegrana bez kodu) | S | sonnet | done | FA-1.35 |
| FA-1.37 | „Zapisz wpłatę z przeszłości” na karcie — data, grosze, waluta, kurs z dnia wpłaty; status od razu `paid`/`completed`; zdarzenia `backfill` (O-25) | L | opus | done (PR #115) | — |
| FA-1.38 | Daty z przeszłości — wpływ zapytania, wysłanie oferty, przegrana; data w ręcznym zapytaniu | M | sonnet | done (PR #117) | FA-1.37 |
| FA-1.39 | Uzupełnienie historii na prod wg `/admin/data-gaps`; sumy vs Stripe/księgowość; robi tj | M | — (człowiek) | dropped | FA-1.35, FA-1.36, FA-1.37, FA-1.38 |
| FA-1.40 | Auto-wysyłka odpowiada na pierwsze zapytanie z formularza — draft z treści formularza, sędzia widzi formularz, porażka zostawia zdarzenie | S | sonnet | done | — |
| FA-1.41 | Limit żądań `POST /api/inquiries` — per IP i per e-mail (Upstash), odrzucone żądanie bez zapisu, AI i maili | M | sonnet | done (PR #122) | — |
| FA-1.42 | Kontrola kosztów auto-odpowiedzi — powtórki z tego samego e-maila bez AI i maili do klienta; dzienny sufit auto-wysyłek | M | sonnet | done | FA-1.40 |
| FA-1.43 | Formularz — honeypot i minimalny czas; podejrzane zapytanie zapisane, ale bez AI i maili | S | sonnet | done | FA-1.42 |
| FA-1.44 | Bateria testów sędziego — rozkład ocen, przypadki brzegowe, wrogi tekst formularza | M | sonnet | dropped | FA-1.40, FA-1.47 |
| FA-1.45 | Włączenie auto-odpowiedzi — lista kontrolna: dev, pierwsza wysyłka na własny adres, flaga na prod, monitoring, wyłączenie; robi tj | S | — (człowiek) | dropped | FA-1.41, FA-1.42, FA-1.43, FA-1.44 |
| FA-1.46 | Auto-wysyłka odpowiada na zapytanie z formularza bez tekstu klienta — dane formularza jako wejście, sędzia widzi ten sam blok | S | sonnet | done | FA-1.40 |
 FA-1.47 | Sędzia auto-wysyłki dostaje wiedzę, z której powstał szkic — ceny i zasady jako źródło prawdy | M | sonnet | done | FA-1.40 |
| FA-1.49 | Maile wychodzące ze skrzynki Zoho trafiają do wątku zapytania — kopia na adres inbound, rozpoznana jako wiadomość człowieka | M | sonnet | done (PR #129) | FA-1.40 |
| FA-1.48 | Auto-wysyłka prowadzi wątek tylko do przejęcia przez człowieka — po ręcznej odpowiedzi agent milczy | M | sonnet | done | FA-1.40, FA-1.49 |
| FA-1.50 | EXPAND — oferta zamiast przewodnika w schemacie: `experience_guides`, `experience_prices`, aliasy slugów, pola treści, `inquiries.brief`; backfill; nic nie usuwa | L | opus | done | — |
| FA-1.51 | SYNC — triggery `guide_id` ↔ `experience_guides`, `price_from` ↔ centy; testy w obie strony z red proofem | M | sonnet | done | FA-1.50 |
| FA-1.52 | Dwa szablony na `/experiences/[slug]` — `_v1/` bez zmian, router po fladze × `page_version`, `?preview=v2` dla admina, 301 z aliasów | M | sonnet | done | FA-1.50 |
| FA-1.53 | Szablon v2 S0–S2 — hero, chipy, 3 linie redukcji ryzyka, sticky widget z kalkulatorem Razem / Depozyt / Saldo; `getExperienceV2()` | L | opus | done | FA-1.52 |
| FA-1.54 | Szablon v2 S3–S9 — w skrócie, w cenie / poza ceną, dla kogo / nie, przebieg dnia, przewodnicy, 4 kroki, cena i depozyt | M | sonnet | done | FA-1.53 |
| FA-1.55 | Szablon v2 S10–S14 + formularz 3-krokowy → `inquiries` + `brief`; recenzje z linkiem, mapa, sezon, FAQ | L | opus | done | FA-1.54 |
| FA-1.56 | Admin — zakładka v2: przewodnicy (wielu), tryb, cennik, pola treści, `page_version`, aliasy slugów | L | opus | done | FA-1.50 |
| FA-1.57 | Pilot v2 — jedna strona NZ na `page_version=2` (prod), 14 dni pomiaru v1 vs v2; robi tj | S | — (człowiek) | dropped | FA-1.51, FA-1.53, FA-1.54, FA-1.55, FA-1.56, FA-1.59 |
| FA-1.58 | Flaga `RESEND_DEV_FAKE` na każdej wysyłce maili (`sendEmail()`, cron `offer-sla`) + odmowa startu na prod z flagą; `docs/05` §10 | S | sonnet | done | — |
| FA-1.59 | Recenzje v2 — zgoda na publikację, `experience_id` przy tworzeniu linku, backfill na prod, S10 tylko ze zgodą | L | opus | done | — |
| FA-1.60 | Lejek v2 mierzalny — eventy GA4 `experience_view`/`section_view`/`form_open`/`form_step` + `page_version`/`page_slug` przy `SUBMIT_LEAD_FORM`; `inquiries.page_version`/`page_slug`; pola w adminie | M | opus | done | FA-1.57 |
| FA-1.61 | Formularz zapytania — 201 bez czekania na agenta AI (`after()`) + przewinięcie/focus na pierwsze błędne pole (v1, v2) | M | sonnet | done | — |
| FA-1.62 | Strona v2 — poprawki z przeglądu Figmy 20 X: copy kroku 4 i notatki dnia, Bring przed Included, S5 schowane, link do profilu przewodnika, Spanish, Chinook, sygnet na mapie, limity zdjęć 30, galeria + sezon + średnia wielkość + ikona kalendarza u ryb, wiele linków licencji | M | sonnet | done | — |
| FA-1.63 | `hero_facts jsonb` — chipy S1 i „At a glance” wpisywane w adminie (puste = wyliczane jak dziś) + techniki muchowe w `TECHNIQUES` | M | opus | done | — |
| FA-1.64 | Biblioteka zdjęć per strona w adminie — „Choose from this page” przy każdym polu zdjęć, bez ponownego uploadu | M | opus | done | FA-1.62 |
| FA-1.65 | Hub kraju v2 — `getDestinationHub()` w warstwie danych, `ExpCard` wyniesiony, szablon: hero z linią dowodu, sezon, gatunki, karty z przewodnikiem, FAQ, recenzje, 3 kroki, inne kraje, kontakt | L | opus | done | — |
| FA-1.66 | Hub kraju — mapa z pinami lokacji (Leaflet jak `/trips`) + pomiar `hub_view` / `section_view` / `hub_card_click` | M | sonnet | done | FA-1.60, FA-1.65 |
| FA-1.67 | Tor jedną komendą — `scripts/lane.sh`: własny worktree, baza, porty i env; testy i obrazki bez portów na sztywno | M | sonnet | done | — |
| FA-1.68 | Opinie klientów — tabela `testimonials` (źródło Trustpilot/direct + link, zgoda, kolejność) + admin `/admin/testimonials` z uploadem do `guide-photos/testimonials/` | L | opus | done | — |
| FA-1.69 | Baner z jedną opinią — strona główna + zastępstwo za pusty S10 na v2 i hubie (kraj strony → ogólna; „Read on Trustpilot ›”) | M | sonnet | done | FA-1.68 |
| FA-1.70 | Treści opinii — zgody klientów, warunki Trustpilota, 3–5 opinii w adminie na prod; robi tj | S | — (człowiek) | dropped | FA-1.68 |
| FA-1.71 | Zdjęcie w opinii — wybór w adminie „na górze" / „z boku" (`testimonials.photo_layout`), baner rysuje pionowe zdjęcie kolumną z boku | S | opus | done | FA-1.68, FA-1.69 |
| FA-1.72 | Auto-wysyłka odwrócona — wysyła domyślnie, STOP tylko przy krytycznym naruszeniu; score informacyjny, bez bramki destination, sufit 20, sędzia widzi to samo co szkic, bez uciętego JSON | M | opus | done | FA-1.47, FA-1.48 |
| FA-1.73 | Szkic — imię guida wolno, dostępności nie; tytuł wycieczki to wskazówka, rejon/styl z wiadomości klienta (South Island ≠ Southland, Highland ≠ wybór klienta); luka Queenstown = wprost + Southland | M | opus | done | FA-1.72 |
| FA-1.74 | Oferta edytowalna — zmiana nazwy/ceny po utworzeniu bez cofania etapu, kilka pozycji, oferta bez odpowiedzi w wątku | M | sonnet | done | — |
| FA-1.76 | Etapy oferty — pominięcie „presented”, cofanie kroków i zmiana zaakceptowanej pozycji, notify/contacts bez wiadomości, przywrócenie z lost (wybór statusu); `paid` tylko ze Stripe | L | opus | done (PR #168) | FA-1.74 |
| FA-1.77 | Payment link — nazwa i opis produktu Stripe widoczne i edytowalne przed utworzeniem; zmiana na istniejącym linku bez zmiany adresu | M | sonnet | done (PR #169) | FA-1.76 |
| FA-1.78 | CI — ponawianie `supabase start` w jobie `db` na przemian z ghcr.io i public.ecr.aws (oba rejestry dławią pobieranie, `toomanyrequests` na PR #169) | S | sonnet | done (PR #170) | — |
| FA-1.80 | Strony publiczne w cache — odczyt sesji poza renderem stron publicznych | M | opus | done (PR #174) | — |
| FA-1.79 | Jeden host kanoniczny `www` — stała adresu zamiast 58 na sztywno; apex → www 308 w Vercelu (tj) | M | sonnet | done (PR #173) | — |
| FA-1.81 | Oferta v2 — dane strukturalne jak v1 (`TouristTrip`+`Offer`, `BreadcrumbList`, `FAQPage`, `og:url/type`) | M | sonnet | done (PR #176) | — |
| FA-1.82 | Huby Norwegii, Szwecji i Finlandii w kodzie + `FAQPage`/`BreadcrumbList`, linki do przewodników i artykułów | M | sonnet | done | — (teksty: Krzysztof) |
| FA-1.83 | Blog, krok 1 — tabela wpisów + publiczny czytnik (metadane, schema, sitemapa), przeniesienie artykułu, koniec stubów | L | opus | done | FA-1.80 |
| FA-1.84 | Blog, krok 2 — edytor w `/admin` (szkic/publikacja, zdjęcia, podgląd, SEO) | L | opus | done | FA-1.83 |
| FA-1.85 | Treść hubów w bazie + edytor w panelu (O-42 → b) | L | opus | done | FA-1.82, FA-1.84 |
| FA-1.86 | Przewodnicy — slugi dla 6, slug obowiązkowy, scalenie Josh Hart, ukrycie 2 pustych, koniec UUID, profile bez oferty poza indeksem | M | sonnet | done (PR #181) | — |
| FA-1.87 | Atrybucja organiku — referrer i strona lądowania przy zapytaniu i zdarzeniach, kanał wyliczany | M | sonnet | done | — |
| FA-1.88 | Higiena sitemapy i listingów — tylko indeksowalne, prawdziwe `lastModified`, canonical stron 2+, opis `/trips`, `og:image` | S | sonnet | done (PR #177, #179) | FA-1.79 |
| FA-1.89 | Oferty — alias dla wycofanego adresu chilijskiego, jeden H1 w v1, generator slugów bez „--” | S | sonnet | done (PR #193) | — |
| FA-1.90 | Linkowanie wewnętrzne — oferty/przewodnicy przy artykułach i hubach, blog na głównej | M | sonnet | done (PR #192) | FA-1.82, FA-1.83 |
| FA-1.91 | Strony techniczne poza indeksem — `noindex`/404 dla tokenów, `alt` pinów, bez `SearchAction` | S | sonnet | done (PR #182) | — |
| FA-1.92 | Lżejsze obrazy i szybszy LCP — kompresja `public/`, priorytet LCP, mniej JS na ofercie | M | sonnet | done (PR #194) | FA-1.80 |
| FA-1.93 | Rolę nadaje tylko serwer — użytkownik nie zmieni swojej roli (`profiles`), `handle_new_user` i `auth/callback` nie przyjmą `admin` z danych konta (pilne, przed SEO) | M | opus | done (PR #175) | — |
| FA-1.95 | Log zdarzeń tylko dla serwera — zamknięty odczyt `inquiry_events` sesją (`anon`, `authenticated`) | S | opus | done (PR #197) | — |
| FA-1.96 | Strony z tokenem bez skryptów zewnętrznych — `/offers/`, `/reviews/`, `/invite/`, `/guide-intake/` + przegląd `?token=`/`?code=` | S | sonnet | done (PR #202) | FA-M.04 |
| FA-1.97 | Blog w nowym stylu — artykuł i lista wg makiety (grain), spis treści sticky, FAQ jako sekcja + `FAQPage`, dyrektywy `:::summary`/`::quote` | L | opus | done | — |
| FA-1.98 | Edytor bloga — „Wstaw zdjęcie” w treści, alt obowiązkowy, autor i „Last checked” per wpis, „Report an outdated rule” | M | opus | dropped | FA-1.97 |
| FA-1.99 | Strona oferty v2 na mobile — bez kalkulatora w treści, dolny pasek w nowym stylu otwiera krok 1, formularz w nowych kolorach | M | sonnet | done | — |
| FA-1.18 | Środowisko dev — projekt Supabase `fjordanglers-dev` (Free) z migracjami i seedem; Vercel Preview na dev, tylko `sk_test` i flagi fake | M | sonnet | done | FA-1.75 |
| FA-1.19 | Skan sekretów w CI — gitleaks (wersja + sha256) jako bramka na PR; jednorazowy skan całej historii | S | sonnet | done | — |
| FA-1.20 | Migracje przez GitHub Actions — `deploy-db.yml`: dev auto po merge do `main`, prod `workflow_dispatch` za bramką Environment `production-db` (wzór DCS) | M | sonnet | done | FA-1.18 |
| FA-1.75 | Preview wyłączone do czasu dev — Ignored Build Step w Vercelu (tymczasowe, zdejmuje FA-1.18); robi tj | S | — (człowiek) | done | — |

## Stage M — aplikacja przewodników (MVP, start najpóźniej 1.12.2026)

Zakres: dokument „Aplikacja dla przewodników — zakres MVP” (Claude Docs) + decyzje tj 4.11 i 10.11.

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-M.01 | Baseline przed startem — czas zapytanie → oferta i close rate z prod | S | — (Claude w app) | done | — |
| FA-M.02 | Audyt panelu i kont przewodnika — co z `/dashboard`, logowania, resetu i zaproszeń działa; raport, bez kodu | M | sonnet | done | — |
| FA-M.03 | Zlecenie do przewodnika w bazie — rekord z podpisanym tokenem, zdarzenia wysłano/otwarto/odpowiedział, skrót na `inquiries` | L | opus | done (PR #198) | — |
| FA-M.04 | Strona zlecenia `/r/[token]` — akceptuj / odrzuć / 1–3 inne daty, bez logowania, mobile-first | M | sonnet | done (PR #200) | FA-M.03 |
| FA-M.05 | Wysyłka zlecenia z karty zapytania — osobisty WhatsApp przez wa.me + oś czasu zlecenia, w miejsce starego przypisania | M | opus | done (PR #211) | FA-M.03, FA-M.04 |
| FA-M.06 | Ponaglenie po 12 h (sezon) / 24 h — flaga admina + przycisk WhatsApp (ręcznie) | M | sonnet | done (PR #217) | FA-M.05, FA-M.12 |
| FA-M.07 | Brief dla przewodnika — nocleg, licencje/permity i notatka FA na stronie zlecenia, z jednego Trip Briefu (migracja: kolumna licencji) | M | sonnet | done (PR #203) | FA-M.04 |
| FA-M.08 | Konta przewodników — zaproszenie, logowanie, reset, sesje (zakres wg audytu) | L | opus | done (PR #196) | FA-M.02 |
| FA-M.09 | Kalendarz 1 — synchronizacja zajętości, Apple (link udostępniania), strona „Connect” przez podpisany link | L | opus | done | — |
| FA-M.10 | Kalendarz 2 — „Connect with Google” (OAuth, odczyt zajętości, tokeny) | L | opus | done (PR #206) | FA-M.09, FA-M.11 |
| FA-M.11 | Zgłoszenia zewnętrzne — klucze VAPID do push + env (szablon Mety odpada, Google zrobione); robi tj | S | — (człowiek) | done | — |
| FA-M.12 | PWA + web push — instalacja, zgoda, push przy nowym zleceniu | L | opus | done (PR #216) | FA-M.08 |
| FA-M.13 | Panel przewodnika — zlecenia, podgląd kalendarza, „Connect” w koncie | M | sonnet | done (PR #207) | FA-M.08, FA-M.03, FA-M.09, FA-M.10 |
| FA-M.14 | Poprawki panelu przewodnika po teście — banery (i), logo, bez blokady sezonu, „Open FjordAnglers app” po podłączeniu kalendarza z linku, link zaproszenia z ekranu bez listingu, logowanie Google schowane | M | sonnet | done (PR #221) | — |
| FA-M.15 | Reset hasła z `await` na wysyłce + strona lądowania (GET nie zużywa tokenu); retry z `Idempotency-Key` we wspólnym `sendEmail`; maile po depozycie do wędkarza/przewodnika wyłączone | M | sonnet | done (PR #220) | — |
| FA-M.16 | ADR-0006 — przedpłata przewodnika przez Stripe Connect, FA jako agent; aktualizacja `CLAUDE.md` i ADR-0001 | S | sonnet | done (PR #238) | — |
| FA-M.17 | Ustawienia Stripe Connect — profil platformy, kraje (EOG, UK, CH, US, CA), branding, zdarzenia kont na `brilliant-glow`, test przelewu do konta IS; robi tj | S | — (człowiek) | dropped | — |
| FA-M.18 | Konto wypłat przewodnika (backend) — konto Connect (Accounts v2, recipient), link do weryfikacji, stan konta z webhooka + `audit_log` | L | opus | dropped | FA-M.16, FA-M.17 |
| FA-M.19 | Panel przewodnika — sekcja „Get paid through FjordAnglers” (stan, przycisk weryfikacji); stan w adminie przewodnika | M | sonnet | dropped | FA-M.18 |
| FA-M.20 | Link depozytu z przedpłatą przewodnika — pole w panelu, przelew po płatności (przedpłata − dokładna prowizja Stripe), zapis podziału, przychód FA = depozyt − przedpłata | L | opus | dropped | FA-M.18 |
| FA-M.21 | Zwrot depozytu z przedpłatą — przycisk w adminie, pełny zwrot + cofnięcie przelewu, roszczenie przy nieudanym cofnięciu | M | sonnet | dropped | FA-M.20 |
| FA-M.22 | Treści modelu agencyjnego — aneks do umowy z przewodnikiem, ToS §6, nazwa produktu na stronie płatności, potwierdzenie z rozbiciem | S | sonnet | dropped | FA-M.16 |
| FA-M.23 | Zakładka Clients w aplikacji przewodnika — lista i karta klienta z kontaktem i kwotą | M | sonnet | done | FA-A.34 |
| FA-M.24 | Treść oferty u przewodnika i „Notify guide” | M | sonnet | done | FA-A.36, FA-M.23 |

## Stage 7 — front: strony z sekcji (Islandia, grudzień 2026)

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-7.01 | Strony z sekcji — model treści (`landing_pages`, `landing_sections`, bucket `landing`), trasa `/[destination]/[page]`, renderer; ukryta = 404 | L | opus | done | — |
| FA-7.02 | Panel `/admin/pages` — edycja, kolejność, pokaż/ukryj, tło z listy, „Podmień zdjęcie” (alt, kadr), audit_log | L | opus | done | FA-7.01 |
| FA-7.03 | Styl 3D — `.b3d*` + komponenty STYLE §5 + wdrożenie na obecnych stronach (STYLE §6) | L | opus | done | — |
| FA-7.04 | `/iceland/day-trips` + wspólne sekcje; formularz przypina zapytanie do oferty (O-56 c); treść migracją, strona ukryta | L | opus | done | FA-7.01, FA-7.03 |
| FA-7.05 | Mapa wód — `WaterMap` (MapLibre + Protomaps self-hosted), katalog wód z OSM wybierany w panelu, jeden kolor, znaczniki + karty wód; wybór zdjęć z Storage w panelu | L | opus | done | FA-7.04 |
| FA-7.06 | `/iceland/salmon-day` — rzeki, tygodnie łososia z ceną „from” (bez dostępności); treść migracją, ukryta | M | sonnet | done | FA-7.04 |
| FA-7.07 | `/iceland/trips` + „Get my suggestion” jako zapytanie; treść migracją, ukryta | M | sonnet | done (PR #234) | FA-7.04 |
| FA-7.08 | `/iceland/multi-day` — slider planów (filtry, talia), noclegi, formularz bez budżetu; treść migracją, ukryta | L | opus | done | FA-7.04 |
| FA-7.09 | Islandzkie oferty v2 → nowe strony: 301 ze starych adresów i ?country=Iceland na /iceland/trips, karta + obszar całej Islandii na /trips, wyjątek profili przewodników, archiwizacja migracją (kod → migracja) | M | sonnet | done | FA-7.07 |
| FA-7.10 | Pomiar i gclid na `/iceland/*` przed kampanią IS: `page_view`, `form_open`/`form_submit` z `form_type`, podgląd bez pomiaru, JSON-LD | M | opus | done | FA-7.04, FA-7.07, FA-7.08 |
| FA-7.11 | Fundament CMS pod tory równoległe — cały schemat, adresy i odczyt w jednym PR, bez zmiany strony | L | opus | done | — |
| FA-7.12 | Wspólne sekcje i kalendarze sezonu w panelu — jedna treść na wybranych stronach CMS | M | sonnet | done (PR #255) | FA-7.11, FA-1.67 |
| FA-7.13 | Strona CMS dla experience'u — tworzenie obok starej, podgląd, przełącznik stara/nowa z cofnięciem, adres bez zmian | L | opus | done | FA-7.11, FA-1.67 |
| FA-7.14 | Huby krajów na CMS-ie — 5 hubów zmapowanych od razu, stary widok i formularz usunięte | L | opus | done | FA-7.11, FA-1.67 |
| FA-7.15 | Mapowanie treści 19 experience'ów na sekcje — generator, pliki treści, lista braków; bez bazy | L | opus | done | — |
| FA-7.16 | Wgranie 19 stron experience'ów — 2 wzorcowe, potem reszta; ukryte; Coyhaique archiwizowane | L | opus | done | FA-7.12, FA-7.13, FA-7.15 |
| FA-7.17 | Koniec szablonów v1 i v2 — usunięcie starych stron i starego edytora treści | M | sonnet | todo | FA-7.16 |
| FA-7.21 | Formularze zapytania: widoczny checkbox newslettera (zapis przez FA-7.20) + pole telefonu z wyborem kraju na gotowej bibliotece; poprawka podwójnego „Create Link” (zrobiona, PR 313) | M | sonnet | done | FA-7.20 |
| FA-7.18 | Agent mailowy odpowiada na zapytania ze stron /iceland/* (bez oferty); telefon wymagany w ich formularzach | M | sonnet | done | FA-7.13 |
| FA-7.19 | Nowy branding maili (krem, logo, grain, karta-bilet, sygnet w stopce listu) + teksty maili do klienta w nowym panelu (`email_templates`) + odpowiedzi w tym samym wątku poczty + załączniki w wysyłce z panelu | XL | fable (zatwierdzony) | done (PR #292, #293) | FA-A.04 |
| FA-7.20 | Strona „Season two” pod /2027 (teksty w nowym panelu) + dwa zapisy na newsletter z potwierdzeniem mailem: ogólny i „Season one crew” (10%) | L | opus | done | FA-7.19 |
| FA-7.22 | Newsletter w nowym panelu: mail składany z wpisów na blogu i własnych grafik, podgląd, test, wysyłka i planowanie, tylko do potwierdzonych zapisów; wypisanie wraca do bazy | L | opus | done | FA-7.19, FA-7.20, FA-7.21, FA-A.32 |
| FA-7.24 | Patagonia i Nowa Zelandia jako regiony na /trips — karta, obszar na mapie, przełącznik w panelu | M | sonnet | done | FA-7.09, FA-7.14, FA-7.16 |
| FA-7.25 | Czyste drzewo stron na wzór Islandii i Nowej Zelandii — wspólne sekcje z jednego miejsca, Patagonia wyrównana, 18 ukrytych kopii do usunięcia, ukryte strony nordyckie | L | opus | review | FA-7.16, FA-A.31, FA-A.33 |

Tory równoległe FA-1.67, FA-7.11–7.17 (kto, gdzie, które pliki, kolejność merge): [`_cms-tory.md`](_cms-tory.md).

## Stage S — Closer: bot SMS do domykania zapytań (grudzień 2026)

Cel: 36% → 55% zapytań z ofertą (cena + termin). Dane i uzasadnienie: projekt Claude „Fjordnalgers”, `claude/islandia-kampania-i-domykanie-2026-12-13.md`.

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-S.01 | Closer — rdzeń + lokalny test na prawdziwych zapytaniach z bazy (`closer:replay`); dziś | L | opus | todo | — |
| FA-S.02 | Closer — wysyłka od dziś: kanał SMS, podpięcie pod nowe zapytania, wyłącznik, handoff do tj (O-SMS-1, O-SMS-2) | M | opus | todo | FA-S.01 |
| FA-S.03 | Closer w main, wyłączony — gałąź FA-S.02 doprowadzona do main, domyślnie nic nie robi | M | sonnet | dropped | — |

## Stage A — nowy panel admina (`admin.fjordanglers.com`), obok starego `/admin`

Fundament (wspólny, po kolei):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.01 | Repo na dwie aplikacje — obecna aplikacja w całości do `apps/web`, zero zmian funkcjonalnych | L | opus | done | FA-7.17, FA-S.03 |
| FA-A.02 | `packages/db` — klienci Supabase, typy i warstwa danych wspólne dla obu aplikacji | L | opus | done | FA-A.01 |
| FA-A.03 | Nowy panel — szkielet `apps/admin` na subdomenie, logowanie, puste sekcje | M | sonnet | done | FA-A.02 |
| FA-A.04 | Role w nowym panelu — konto Krzycha (`staff`), Numbers tylko dla właściciela | L | opus | done | FA-A.03 |
| FA-A.05 | `packages/core` cz. 1 — silnik zapytań: fazy, historia zdarzeń, wiadomości i kanały | L | opus | done | FA-A.02 |
| FA-A.06 | `packages/core` cz. 2 — AI przy zapytaniu i link do zaliczki | L | opus | done | FA-A.05 |

Tor Krzycha (dane do uzupełniania):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.10 | Dane przewodnika — stałe pola, cennik (pozycje × liczba osób, opcjonalny obszar), potwierdzenie każdej wartości | L | opus | done | FA-A.02 |
| FA-A.11 | Ekran Guides — lista, karta, edycja, potwierdzanie wartości, cennik | L | opus | done | FA-A.10, FA-A.04 |
| FA-A.12 | Obszary działania na mapie, cennik przypięty do obszaru | M | sonnet | done | FA-A.11 |
| FA-A.13 | Import rozmów — wgranie eksportów (WhatsApp, Instagram, Messenger), maile, iMessage; przypięcie do ludzi | L | opus | done | FA-A.04 |
| FA-A.14 | Baza wektorowa z rozmów (nowy dostawca dopuszczony przez tj 17.12) | L | opus | done | FA-A.13 |
| FA-A.15 | AI wyciąga wartości pól przewodnika z rozmów, ze źródłem; kolejka do potwierdzenia | L | opus | done | FA-A.10, FA-A.14 |
| FA-A.16 | Zarządzanie przewodnikiem — opcje z aplikacji, umowa z dowodem, pliki | L | opus | done | FA-A.11 |
| FA-A.17 | Lokalizacje tym samym torem | L | opus | done | FA-A.15 |
| FA-A.18 | Strona instrukcji bota | M | sonnet | done | FA-A.04 |
| FA-A.19 | Bot i agent biorą fakty z potwierdzonych danych | L | opus | todo | FA-A.15, FA-A.06 |

Tor tj (zapytania i liczby):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.20 | Nowe fazy zapytań w silniku (New, Collecting info, Waiting guide, Offer presented, Awaiting payment, Paid, Completed, Lost, Cancelled, Postponed) | L | opus | done | FA-A.05 |
| FA-A.21 | AI ustawia fazę i pisze podsumowanie przy każdej zmianie, z zapisem pod lejek | L | opus | done | FA-A.20, FA-A.06 |
| FA-A.22 | Lista Inquiries — nowe na górze, faza, ostatnia wiadomość, podsumowanie, Odłożone schowane | M | sonnet | done | FA-A.21, FA-A.03 |
| FA-A.23 | Karta zapytania — wątek ze wszystkich kanałów, podsumowanie, ręczna poprawka fazy | M | opus | done | FA-A.22 |
| FA-A.24 | Wiadomość — wskazówka, Generate draft, wysyłka mailem albo SMS-em (SMS: USA i Kanada) | L | opus | done | FA-A.23 |
| FA-A.25 | Follow-upy — licznik ciszy, przypomnienia, powrót Odłożonych w terminie klienta | M | sonnet | done | FA-A.23 |
| FA-A.26 | Szkic oferty z rozmowy, Create Link, zapis danych oferty pod statystyki | L | opus | done | FA-A.23, FA-A.10 |
| FA-A.27 | Prośba do przewodnika o day trip z karty zapytania | M | sonnet | done | FA-A.23 |
| FA-A.28 | Numbers — lejek z wyborem okresu | L | opus | done | FA-A.21, FA-A.26 |
| FA-A.29 | Opieka po zaliczce — potwierdzenie zaopiekowania, przypomnienia przed i po wyjeździe | M | sonnet | done | FA-A.23 |

Oferty (pierwsze dla Krzycha, przed A.13–A.19; tj 19 XII 2026):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.30 | Oferty w nowym panelu — drzewo hub → lokalizacja → strony, edytor sekcji bez zmian | L | opus | done | FA-A.04 |
| FA-A.31 | Nowa strona pod hubem — z experience, pusta albo duplikat; 301 ze starego adresu oferty | L | opus | done | FA-A.30 |
| FA-A.32 | Supabase-style dashboards — nowy wygląd całego nowego panelu, zakładki w sekcjach (makiety → kod) | XL | fable (zatwierdzony) | done | — |
| FA-A.33 | Poprawki nowego panelu — przewodnicy na stronach, profil przewodnika, bez lokalizacji, bez ramki na zdjęciu kraju, zmiana adresu (**priorytet**) | L | opus | done | FA-A.16, FA-A.31 |

Oferty klientów (tj 23 XII 2026, razem z FA-M.23 i FA-M.24):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.34 | Klient gotowy dla przewodnika — przypisanie, daty, wyjątek voucher, kwota z opcjonalnym rozbiciem, czerwone oznaczenia | L | opus | done | FA-A.27 |
| FA-A.35 | Plik oferty na karcie klienta — znacznik, PDF albo Word, historia, dołączanie do odpowiedzi jednym kliknięciem | M | sonnet | done | FA-A.34 |
| FA-A.36 | AI czyta ofertę — pola ze źródłem, wybór wariantu, potwierdzanie | L | opus | done | FA-A.35 |

Braki nowego panelu (tj 25 XII 2026):

| id | title | diff | model | status | depends |
|---|---|---|---|---|---|
| FA-A.37 | Screeny rozmów i nowe zapytania — jedno pole w Inquiries, AI czyta i wskazuje klienta, człowiek potwierdza | L | opus | done | FA-A.24, FA-A.32 |
| FA-A.38 | Obsługa klienta na karcie — maile ze skrzynki, pisanie bez AI, zmiana dat, usuwanie, Trustpilot po wyjeździe, problemy z wyjazdów | L | opus | done | FA-A.36, FA-A.37, FA-M.24 |
| FA-A.39 | Blog i opinie w nowym panelu — edytor z podglądem artykułu, opinie z Trustpilot wklejane ręcznie ze zdjęciem | M | sonnet | done | FA-A.32 |
| FA-A.40 | Pieniądze — przegląd tygodnia z celami, finanse miesiąc po miesiącu, reklamy według krajów | L | opus | done | FA-A.28, FA-A.32 |
| FA-A.41 | Destynacje i jakość — gotowość krajów, porównanie, popyt poza ofertą, problemy, wyniki przewodników, opinie | L | opus | done | FA-A.38, FA-A.39, FA-A.40 |
| FA-A.42 | Today — oferty do zrobienia i do wysłania: AI wypełnia dane z rozmowy, tj akceptuje i zleca z deadline'em | L | opus | done | FA-A.36 |
| FA-A.43 | Szybki panel — treść ekranu do 1 s, stan ładowania na każdym ekranie, powrót na listę od razu | L | opus | done | FA-A.38 |
| FA-A.44 | Menu w grupach oraz Week, Finances i Ads w układzie Numbers | L | opus | done | FA-A.41 |
| FA-A.46 | Inquiries fixes in the new panel — payment link, Ask guide, sent requests, SMS from my phone, calendar | L | opus | done | FA-A.44 |
| FA-A.47 | "Dziś", follow-ups and Went silent in Inquiries | L | opus | in_progress | FA-A.46 |

Pełne pliki zadań: FA-A.01–A.06, FA-A.10–A.19 (tor Krzycha, 19 XII 2026; A.11, A.13, A.16 czekają na zatwierdzenie obrazu ekranu, A.18/A.19 na O-64/O-67) i FA-A.20–A.30 (tor tj, 19 XII 2026; obrazy ekranów A.23, A.25, A.26, A.28, A.29 do zatwierdzenia przez tj). Wiersze poniżej to plan zaakceptowany przez tj 17 XII 2026.

## Stages 2–8

Tasks are written when the preceding stage reaches `review`. Stage outlines: `REBUILD_PLAN.md` §8.
Stage-1 files written: FA-1.01–1.16 (complete). FA-1.05, 1.07, 1.08, 1.10 written 19 IX 2026 after FA-1.12 landed.
FA-1.15 (UI panelu admina) dopisane 20 IX 2026 — decyzje tj D1–D5 w pliku zadania; otwarte O-17.
FA-1.16 (domknięcie pętli depozytu) dopisane 20 IX 2026 — decyzje tj D1–D3 w pliku zadania.
FA-1.21–1.26 dopisane 22 IX 2026 (/wf-plan fa 17): wiedza agenta w bazie (decyzja tj, opcja C), O-18–O-22 rozstrzygnięte. FA-1.20 zajęte w innym wątku.
FA-1.18, FA-1.19 dopisane 22 IX 2026 — luki z audytu agent-workflow (środowisko dev, skan sekretów); rozpisane ponownie przez wf-plan tego samego dnia (+ FA-1.20, FA-1.75), decyzje tj D1–D4 w plikach zadań.
FA-1.27 dopisane 22 IX 2026 (/wf-plan) — hybryda auto-wysyłki, decyzje tj D1–D5 w pliku zadania; plik trafił na stage-1 23 IX razem z archiwum `AGENT_RULES`.
FA-1.28–1.32 dopisane 24 IX 2026 (wf-plan) z wierszy FA-1.18 w `docs/deferred-tasks.md`; decyzje tj w plikach zadań. Ścieżka krytyczna przed wydaniem paczki `stage-1`: FA-1.28 → FA-1.29.
FA-1.35–1.39 dopisane 27 IX 2026 (/wf-plan fa „wykresy pokazują prawdę”) — decyzje tj: D1 każdy rekord osobno, D3 pełny zakres; O-25 rozstrzygnięte. Od 27 IX bazą PR-ów jest `main` (`stage-1` zamknięty po FA-1.34). Ścieżka krytyczna: FA-1.37 → FA-1.38 → merge do `main` → FA-1.39.
FA-1.40 dopisane 1 X 2026 (/wf-plan fa „fixing this”) — luka FA-1.34: auto-wysyłka nie obsługiwała pustego wątku; decyzje tj D1 (auto-wysyłka), D2 (formularz z zapytania).
FA-1.41–1.45 dopisane 2 X 2026 (/wf-plan fa „ochrona formularza przed włączeniem auto-odpowiedzi”) — luka: `POST /api/inquiries` bez limitu i ochrony przed botami, a po FA-1.40 każde żądanie uruchamia AI i maile. Decyzje tj: O-26 Upstash, O-27 honeypot + czas, O-28 zapis zawsze + pominięcie AI i maili dla powtórek, O-29 fail-open, O-30 sufit 5 auto-wysyłek dziennie na start; pakiet pełny. Ścieżka krytyczna: FA-1.41 ∥ FA-1.42 → FA-1.43; FA-1.44 równolegle → FA-1.45.
FA-1.50–1.57 dopisane 5 X 2026 (/wf-plan fa „strona ofertowa = oferta, nie przewodnik”, `docs/proposals/2026-10-05-experience-offer-centric.md`) — expand → sync → switch → pilot; CONTRACT (drop + rename) odłożony do etapu 4 (`docs/deferred-tasks.md`). Decyzje tj: O-31 cena całkowita, O-32 nadpisanie do ~15%, O-33 warianty = osobna strona, O-34 wszyscy przypięci przewodnicy, O-35 zwrot depozytu globalny FA + pogoda per oferta, O-36 SLA per oferta; `brief` już w EXPAND; numeracja ciągła (etapy 2–3 odłożone). Ścieżka krytyczna: FA-1.50 → FA-1.52 → FA-1.53 → FA-1.54 → FA-1.55 → FA-1.57; FA-1.51 ∥ FA-1.56 po FA-1.50.
FA-1.58–1.59 dopisane 8 X 2026 (/wf-plan fa po review FA-1.55) — incydent z mailami mimo flagi fake i puste S10 bez zgody. Decyzje tj: O-37 (a), O-38 (a), D1 (a) blokada flagi na prod, D2 FA-1.57 zależy też od FA-1.51 i FA-1.59. Ścieżka krytyczna do pilota: FA-1.59 → FA-1.57; FA-1.58 pierwsze (zdejmuje zakaz spacerów po formularzu).
FA-1.60 dopisane 14 X 2026 (zlecone przez tj jako „FA-1.58”, numer zajęty → FA-1.60, decyzja tj) — pomiar lejka pilota v2; FA-1.57 przestawione na `in_progress` (pilot live od 14.10 ~16:40), decyzja tj.
FA-1.61 dopisane 15 X 2026 przez tj po teście prod FA-1.60 (32 s na odpowiedź; brak przewinięcia do błędu).
FA-1.62–1.64 dopisane 20 X 2026 (/wf-plan fa „exp v2 pages z komentarzy w Figmie”, plik `rk2npoNp3oSQO9km7SN2tE`) — 18 uwag tj scalone w 3 zadania (decyzja tj: „keep it simple”). Decyzje tj: O-39 (a) `hero_facts jsonb`, O-40 (b) ikona kalendarza przewija do formularza, O-41 (a) biblioteka per strona. Ścieżka: FA-1.62 → FA-1.64; FA-1.63 równolegle (migracja).
FA-1.65–1.66 dopisane 20 X 2026 (/wf-plan fa „strony krajów jak Rod Society”) — hub kraju jako strona research-intent i landing dla fraz generycznych. Decyzje tj: O-42 (c) hybryda (dane z ofert + treść w `destinations.ts`), O-43 (b) sezon/FAQ ręcznie per hub, O-44 hero z danych + cytat ręczny, O-45 (b) mapa w zakresie, D1 hub live od razu po merge; pięć zadań scalone do dwóch (tj). Ścieżka: FA-1.65 → FA-1.66 (po merge FA-1.60) → test Ads 14 dni (tj).
FA-1.20 przepisane, FA-1.67 dopisane 22 X 2026 (/wf-plan fa „environment”) — po FA-1.63: cztery rundy o env, cztery restarty WSL (dysk C: ~2 GB), nieudany ręczny push na prod (hasło). Decyzje tj: prod przez Action za bramką jak w DCS, FA-1.63 czeka na FA-1.20; Stripe opcjonalny w env.ts zostaje w deferred.
FA-1.68–1.70 dopisane 23 X 2026 (/wf-plan fa „testimonial baner”) — opinie spoza `reviews` (Trustpilot + bezpośrednie ze zdjęciami). Decyzje tj: D1 (b) tabela + admin, Trustpilot = link + oznaczenie źródła (bez API), D2 (b) główna + zastępstwo za pusty S10, D3 (a) cytat + link, O-46 (a), O-47 (a); tabela i admin scalone (L). Ścieżka: FA-1.68 → migracja na prod (tj) → FA-1.69 ∥ FA-1.70.
FA-1.72–1.73 dopisane 26 X 2026 (rozmowa z tj „agent w ogóle nie wysyła”) — odczyt prod: 35 wstrzymań przez sędziego, z tego 10 ucięty JSON (jedno 0.95/send=true zgubione), ~15 nadmiernej ostrożności, a 5 z 5 „wymyślonych dat” pochodziło z formularza, którego sędzia nie widzi. Decyzje tj: wysyłka domyślna, STOP tylko: skarga/problem, konkurencja, prośba o kontakt do guida, szkic sprzeczny z wiedzą (+ proponowane: przeinaczenie rozmowy); brak destination nie blokuje; sufit 20; imię guida wolno, dostępności nie; tytuł wycieczki niewiążący; Queenstown = luka + Southland; O-48. Ścieżka: FA-1.72 → FA-1.73; przed prod tj zmienia wpis `instructions` (zakaz imienia guida).
FA-1.74, FA-1.76, FA-1.77 dopisane 27 X 2026 (/wf-plan fa „poprawki panelu admina — oferta i płatność”) — za dużo blokad w karcie „Next step”, oferta nieedytowalna, payment link bez podglądu. Decyzje tj: D1 (a) edycja w miejscu, D2 wszystkie blokady zdjęte + przywrócenie z lost, D3 (a) zmiana na istniejącym linku, D4 trzy zadania, D5 (a) wybór statusu przy przywracaniu. Ścieżka: FA-1.74 → FA-1.76 → FA-1.77 (ta sama karta, sekwencyjnie). FA-1.75 zajęte.
FA-1.79–1.92 dopisane 3 XI 2026 (/wf-plan fa „SEO z audytu `docs/audit/seo-audit-2026-11.md`”, PR #171). Decyzje tj: D1 host `www` (308), D2 treść hubów w tabeli z edytorem — najpierw w kodzie (FA-1.82), potem FA-1.85; D3 rekomendacje z audytu; D4 blog A (tabela + edytor) w dwóch krokach; D5 regiony/rzeki później; D6 kolejność wg raportu; artykuły pakietu 15.11 wchodzą po 15.11 z bloga (c). Ścieżka do 15.11: FA-1.79 ∥ FA-1.80 ∥ FA-1.81 ∥ FA-1.82 → FA-1.88 → zgłoszenie sitemapy w GSC (tj). Po 15.11: FA-1.83 → FA-1.84 → FA-1.85; FA-1.86, 1.87, 1.89, 1.91 dowolnie; FA-1.90 po 1.82+1.83; FA-1.92 po 1.80.
FA-1.93 dopisane 4 XI 2026 (/wf-next → /wf-plan fa „user może zmienić swoją rolę na admina”) — trzy drogi do admina: polityka UPDATE `profiles` bez ograniczeń, `handle_new_user` z `raw_user_meta_data`, `auth/callback` z `user_metadata` kluczem serwisowym. Decyzje tj: A (pilne, przed SEO), D1 (b) callback nie zapisuje roli, D2 Opus; plik zadania w pierwszym commicie gałęzi. Moduł kont poza adminem do przebudowy (deferred).
FA-1.95 dopisane 16 XI 2026 — znalezione w FA-M.03: polityka `authenticated reads events` `USING (true)` (1809 zdarzeń / 161 zapytań czytelne dla każdego zalogowanego). Decyzja tj: bez polityki admina, odczyt sesją zamknięty całkowicie; merge przed FA-M.03.
FA-M.01–M.13 dopisane 10 XI 2026 (/wf-plan fa „MVP aplikacji przewodników”, dokument MVP w Claude Docs). Numeracja FA-M (decyzja tj). Decyzje tj: D1 wszystkie 6 funkcji na 1.12; O-51 (a) szablon Mety z linkiem; O-52 (a) rekord zlecenia; O-53 (c) ponaglenie do przewodnika + flaga admina, 12/24 h; O-54 „Connect with your calendar” — Google przez logowanie, Apple link udostępniania, w koncie + podpisany link; audyt kont przed kontami; FishingBooker ręcznie. Baseline policzony 10.11 (FA-M.01). Ścieżki: zlecenie FA-M.11 (Meta) + FA-M.03 → M.04 → M.05 → M.06; konta FA-M.02 → M.08 → M.12, M.13; kalendarz FA-M.09 → M.10 (+ FA-M.11 Google) → M.13; FA-M.07 dowolnie.
FA-1.96 dopisane 17 XI 2026 (/wf-plan fa po review FA-M.04) — przeciek tokenów z adresu do Google/Meta/Clarity na pozostałych stronach z tokenem. Decyzje tj: D1 (a) wszystkie cztery trasy, D2 (a) bez unieważniania. Zależy od merge FA-M.04 (#200).

FA-1.97–1.98 dopisane 23 XI 2026 — makieta bloga z kanwy Claude Design (`docs/design/blog-2026-11/`) + błąd spisu treści (fixed nad hero i stopką) + ręczny upload zdjęć artykułu o NZ do bucketu. Decyzje tj: „Topic hubs” → `/blog?category=…`; FAQ + `FAQPage`; `:::summary`, `::quote{…}`; `last_checked_at` osobno; autor per wpis; `mailto:` do zgłoszeń.

FA-7.01–7.08 dopisane 6 XII 2026 (/wf-plan fa „strony Islandii”, paczka `docs/design/iceland-2026-12/`, PR #224). Decyzje tj: O-07 → (b) tabele + panel; O-56 (c) strona z sekcji, formularz wskazuje ofertę przewodnika; treść startowa na prod migracją z danymi, strona `visible = false`, włącza tj w panelu; O-57 MapLibre + MapTiler; numeracja FA-7; publikacja strona po stronie (day-trips pierwsza); mniej zadań (wspólne sekcje przy day-trips, styl + restyle w jednym). Ścieżka: FA-7.01 → FA-7.04 (+ FA-7.02 przed włączeniem, FA-7.03 przed 7.04) → tj włącza day-trips; potem 7.05, 7.06, 7.08; 7.07 po O-58. Przed włączeniem stron: O-59 (zgody na zdjęcia).

FA-M.16–M.22 dopisane 9 XII 2026 (/wf-plan fa „Stripe Connect — przedpłata przewodnika jednym linkiem”; prośby Seby i Jána). Decyzje tj: wariant A (link na koncie FA, przelew części przewodnika na jego konto Connect, FA jako agent przewodnika); O-60 dokładna prowizja po płatności; O-61 przelew i wypłata od razu (ryzyko zwrotu po wypłacie przyjęte); O-62 kwota ręcznie; D1 pełna wersja ze zwrotami (M.21). Kraje: EOG, UK, CH, US, CA — Chile/Argentyna poza zasięgiem z platformy w PL. Ścieżka: M.16 + M.17 → M.18 → M.20 → M.21; M.19 po M.18; M.22 przed pierwszym linkiem live.

FA-7.11–7.17 dopisane, FA-1.67 przepisane 15 XII 2026 (/wf-plan fa „wszystkie experience'y i huby na CMS”). Decyzje tj: adresy `/experiences/…` bez zmian; cena „od” + tabela z oferty, bez kalkulatora; Coyhaique wypada; rekord oferty zostaje, usuwamy wygląd i stary edytor; sekcje współdzielone między wybranymi stronami; huby od razu na CMS, bez wersji obok; podział na tory równoległe, każdy w swoim czystym środowisku (wzór DCS). Fala 0: FA-7.11 ∥ FA-1.67 ∥ FA-7.15. Fala 1: FA-7.12 ∥ FA-7.13 ∥ FA-7.14. Potem FA-7.16 → przegląd Krzycha i przepinanie stron (Southland ostatni) → FA-7.17.

FA-M.17–M.22 wstrzymane 16 XII 2026 (tj): szukamy uniwersalnego rozwiązania wypłat.

FA-A.01–A.30 i FA-S.03 dopisane 17 XII 2026 (/wf-plan fa „nowy panel admina”). Decyzje tj 16–17 XII: nowy panel jako druga aplikacja z tego samego repo na subdomenie, stary `/admin` równolegle; kolejność: fundament, potem tor Krzycha (dane przewodników z rozmów, potwierdzane) równolegle z torem tj (Inquiries, Numbers); agent nigdy nie zgaduje; jedna reguła ceny (od ceny z cennika −10% dla FA, +20% dla klienta); SMS z panelu tylko USA/Kanada, reszta przez zrzuty i iMessage; agent mailowy odpisuje sam jak dziś do czasu dopracowania bota. Poza planem, później: reguła „powiadomienie → po 5 min odpowiedź” z losowym opóźnieniem 2–8 min, bot sprawdzający obszar na mapie, skrzynka na zrzuty.

FA-A.34–A.36 i FA-M.23–M.24 dopisane 23 XII 2026 (/wf-plan fa „oferty klientów”). Decyzje tj: przewodnik widzi potwierdzoną treść oferty jako tekst, nigdy plik; widzi tylko kwotę, którą sam dostanie, opcjonalnie z rozbiciem; nigdy nie widzi niepotwierdzonych dat (wyjątek: voucher, akceptowany przez nas); konto obowiązkowe; powiadomienie tylko po kliknięciu. Kolejność: FA-A.34, potem FA-M.23 ∥ FA-A.35 → FA-A.36 → FA-M.24.

FA-A.37–A.41 dopisane 25 XII 2026 (/wf-plan fa „braki nowego panelu”). Decyzje tj: screeny wrzuca się w jedno pole w Inquiries, zapisuje się sam tekst po potwierdzeniu; zapytanie wymaga jednego dowolnego kontaktu; maile pisane ze skrzynki, także do przewodników, trafiają do rozmowy klienta; usunięcie zapytania na stałe; po wyjeździe tylko link do Trustpilot; zarobek = nasza opłata z dnia wpłaty, w euro, zwrot obniża miesiąc wpłaty; reklamy według krajów; gotowość kraju = 3 przewodników, 3 cenniki, strona kraju i jedna strona wyjazdu. Bez edytora starych ofert: strony pod krajem mają własne ceny i przewodników. Kolejka: A: 37 → 38 · B: A.36 → M.24 → 39 → 41 · C: 40. Nierozpisane: uprawnienia i konta zespołu, błędy panelu w Sentry, usunięcie starego `/admin`.

FA-A.42 dopisane 25 XII 2026 (/wf-plan fa „Today”). Decyzje tj: na razie tylko oferty; AI wypełnia dane i deadline z rozmowy, człowiek akceptuje; mail przy zleceniu; ekran startowy u obu. Kolejka po zmianie (blog i destynacje przechodzą z B do C): A: 37 → 38 · B: A.36 → 42 → M.24 · C: 40 → 39 → 41. Pomysł na później, po FA-A.38: sterowanie panelem z Claude (MCP).

FA-A.43–A.44 dopisane 26 XII 2026 (/wf-plan fa, uwagi tj do nowego panelu). Decyzje tj: klik reaguje od razu, stany ładowania w całym panelu; powrót na listę pokazuje ją sprzed chwili i odświeża w tle; do Europy przenosimy na razie tylko panel; grupy rozwijają się w menu (Site, Mail, Money); Week, Finances i Ads w układzie Numbers. Kolejka: B: 43 · C: 41 → 44.
