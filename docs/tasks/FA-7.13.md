---
id: FA-7.13
title: Strona CMS dla experience'u — tworzenie obok starej, podgląd, przełącznik stara/nowa z cofnięciem, adres bez zmian
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.13-experience-cms
pr: https://github.com/tj0517/Fjordanglers/pull/257
depends_on: [FA-7.11, FA-1.67]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.13 — Strona CMS dla experience'u

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/tasks/_cms-tory.md` — twój tor, pliki, których jesteś właścicielem, i kontrakt z innymi torami
- `docs/tasks/FA-7.11.md` — schemat, adres strony i odczyt po ofercie, już gotowe
- `src/app/experiences/[slug]/page.tsx`, `preview/page.tsx`, `_v2/ExperienceV2.tsx` — dzisiejszy router v1/v2 i to, co strona v2 liczy z oferty
- `src/app/(hub)/[destination]/[page]/page.tsx`, `src/components/landing/landing-page-view.tsx` — render strony z sekcji, pomiar, JSON-LD
- `src/lib/supabase/landing-queries.ts`, `src/lib/landing/page.ts` — odczyt strony, `LandingOfferRef`
- `src/lib/landing/section-types.ts` — `offer_summary`, `price_list`, `guide_portraits`, `inquiry_form`
- `src/lib/pricing/experience-price.ts` — `fromPrice`, `customRange`: jedyne miejsce liczenia ceny „od”
- `src/app/api/inquiries/route.ts`, `src/lib/inquiries/create.ts` — przypięcie zapytania do oferty, `page_slug`, `page_version`
- `src/components/admin/experience-v2-editor/PublicationSection.tsx`, `src/app/admin/pages/**` — panel
- `docs/tasks/FA-7.10.md` — pomiar i gclid na stronach z sekcji

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Każdy experience może dostać stronę złożoną z sekcji, edytowaną jak strony Islandii w `/admin/pages`,
bez ruszania starej. Admin ogląda nową w podglądzie, a potem jednym przełącznikiem podmienia wygląd
pod tym samym adresem `/experiences/<slug>`. Drugie kliknięcie cofa. Oferta (`experience_pages`)
zostaje źródłem ceny, przewodników i zapytań; CMS trzyma tylko treść i układ.

## Zakres
- [ ] Odczyt bieżącego stanu (do raportu): co strona v2 pokazuje i liczy z oferty, jakie zdarzenia wysyła, jak zapytanie jest przypinane.
- [ ] Panel experience'u: „Utwórz stronę CMS” (ukryta, z układem startowym sekcji), „Edytuj”, „Podgląd”, przełącznik „Na stronie: stara / nowa”. Przełącznik to `visible` strony CMS (kontrakt). Lista `/admin/experiences` pokazuje stan: brak, ukryta, na żywo; edycja sekcji w istniejącym `/admin/pages/<id>`.
- [ ] `/experiences/<slug>` rysuje stronę CMS, gdy przełącznik jest na „nowa”, inaczej v1/v2 jak dziś. Przełączenie działa od razu, bez deployu. Aliasy starych slugów i 308 działają bez zmian.
- [ ] Cena i przewodnicy czytani z oferty w chwili renderu, nigdy kopiowani do sekcji: cena „od” w `offer_summary` z `experience-price.ts` (ta sama liczba co na hubie), tabela cen dni × wędkarze z `experience_prices` w nowym typie `offer_prices`, portrety z `experience_guides`. Bez kalkulatora ceny (decyzja tj).
- [ ] Formularz na stronie experience'u zawsze przypina zapytanie do tej oferty, z regułami oferty (min/max dni, wędkarze na przewodnika), z gclid/utm/first touch. Zapytanie z nowego wyglądu ma `page_version = 3` i ten sam `page_slug` co dotąd — do porównania konwersji.
- [ ] Reszta parytetu z v2: canonical, OG, JSON-LD oferty + breadcrumb + FAQ, `page_view` i zdarzenia formularza, konwersja Ads; podgląd niczego nie mierzy.

## Gotowe, gdy
- [ ] Test + zrzuty: utworzenie → podgląd → przełączenie na nową → cofnięcie; po każdym kroku `curl` publicznego adresu pokazuje właściwą wersję, status 200.
- [ ] Red proof: przełączenie na stronę bez formularza, bez H1 albo przy ofercie, która nie jest `active`, odrzucone z powodem; nie-admin dostaje 404 na podglądzie i odmowę w akcji.
- [ ] Test: cena „od” na stronie CMS = cena na karcie huba dla oferty `fixed` z cennikiem, `custom` z widełkami i oferty v1; zmiana w `experience_prices` zmienia stronę bez edycji sekcji.
- [ ] Test: zapytanie z formularza ma `experience_page_id`, `guide_id` głównego przewodnika, `trip_country`, `gclid`, `landing_path` i znacznik nowego wyglądu; próba podmiany oferty w żądaniu nie zmienia danych strony.
- [ ] `curl` przed i po przełączeniu: ten sam canonical, jeden wpis w `sitemap.xml`, obecne trzy bloki JSON-LD; `/experiences/<stary alias>` → 308. Oferta bez strony CMS renderuje się bez zmian (testy golden v1/v2 przechodzą bez edycji).
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Treść stron i zdjęcia → FA-7.15/7.16. Huby → FA-7.14.
- Usuwanie v1/v2 i starego edytora → FA-7.17.
- Zmiana adresów ofert, zmiany w cenach i prowizji, nowy wygląd sekcji.
- Mapa wód poza Islandią (katalog wód istnieje tylko dla Islandii); lokalizacja jako tekst.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Tor nie zmienia schematu. Jeśli brakuje kolumny, tabeli albo zmiany w pliku innego toru — STOP i pytanie do tj.
- Przed otwarciem PR i po każdym merge innego toru: `git merge origin/main`, `supabase db reset` u siebie, testy od nowa.
- Żadnego przełączania ofert na prod przez agenta.
- Testowe zapytania tylko lokalnie z flagami fake.
- Przed startem sprawdź, czy gałąź `feat/fa-s.02-closer-sms-channel` jest zmergowana: dotyka obsługi nowego zapytania. Jeśli nie — zapytaj tj o kolejność.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test && pnpm build
```

## Notatki z realizacji
- 2026-12-15, tj: najpierw CMS obok każdego experience'u, potem treść, potem przegląd Krzycha; przepinanie stron jedna po drugiej z panelu; stare usuwamy, gdy wszystkie są gotowe.
- 2026-12-15, tj („Okej” na plan): adresy `/experiences/…` bez zmian; cena „od” + tabela z oferty, bez kalkulatora; rekord oferty zostaje.
- 2026-12-16, tj (kolejność z FA-S.02, decyzja B): startujemy bez czekania na #243, także z częścią w `src/app/api/inquiries/route.ts`. Zmiana #243 w route.ts to ~12 linii wokół nocnej autoodpowiedzi e-mail — diff tego zadania trzyma się od tego bloku z daleka. Kto merguje drugi, robi `git merge origin/main` i powtarza testy zapytań.
- 2026-12-16, tj (checkbox „visible” w formularzu strony, decyzja B): jednorazowa zgoda na edycję `src/components/admin/landing/page-form.tsx` i `saveLandingPage` w `src/actions/landing.ts` (+ testy), tylko po to: dla `kind = experience` checkbox zastąpiony notką, że stronę przełącza się w panelu experience'u (z linkiem); serwer dla `kind = experience` ignoruje `visible` z formularza i zostawia wartość z bazy (zapis nie jest odrzucany — SEO i hero dalej da się edytować na ukrytej i na żywej stronie). Tylko nowa akcja przełącznika zmienia `visible` strony experience'u. Red proof: spreparowany zapis visible=true na ukrytej zostawia ukrytą, visible=false na żywej zostawia żywą; strony `page` i `hub` bez zmian. Diff minimalny — tor A może edytować te same pliki.
- 2026-12-16, tj: poza zakresem — na żywej stronie experience'u admin nadal może ukryć albo usunąć sekcję formularza; potwierdzić odczytem i dopisać do `docs/deferred-tasks.md` jako decyzję tj przed tym, jak FA-7.16 przełączy jakąkolwiek stronę.
- 2026-12-16, tj (widok strony z sekcji, decyzja A): jednorazowa zgoda na addytywne zmiany w `src/components/landing/landing-page-view.tsx`, `src/components/analytics/experience-funnel.tsx` i `src/lib/gtag.ts` (+ ich testy). Każde z: (1) wersja 3 idzie do GA4 jako '3', 1 i 2 bez zmian; (2) w podglądzie nic nie jest wysyłane — ani GA4, ani Ads, ani web_events; (3) `page_slug` to goły slug oferty jak w v1/v2, nie `experiences/<slug>` — w zapytaniu i w GA4; (4) formularz zawsze przypina do oferty tej strony, także gdy sekcja `inquiry_form` ma opcje (bez oferty albo z inną ofertą) — opcja ustawia tylko `selected_option`; min/max dni i wędkarze na przewodnika z oferty w formularzu i w API (dziś `form_type = inquiry_form` wnosi regułę 1 dnia); (5) bez wejścia „strona oferty” strony renderują się i mierzą jak dziś — istniejące testy landingów przechodzą bez edycji. Baner podglądu ukrytej strony experience'u: „Admin preview — this page is not live: the public sees the old page”. Od teraz mała addytywna zmiana poza torem nie jest STOP-em (minimalny diff, test, wpis w PR); STOP nadal: schemat, prod, zmiana wyglądu/zachowania istniejących stron, przepisanie cudzego pliku, decyzje produktowe, bramki z promptu.
- 2026-12-16, tj (ping Ads w podglądzie, decyzja A): automatyczny page view tagu Google Ads z layoutu w podglądzie admina zostaje — to przyjęty wyjątek od „podgląd nic nie wysyła”; kod tego zadania nadal nie wysyła z podglądu nic (GA4, konwersja Ads, web_events). Dwa wiersze w `docs/deferred-tasks.md`: (1) page view Ads na wszystkich podglądach admina, (2) żywe tagi Google ładują się na localhost. Zgoda na jedno testowe zapytanie z formularza w przeglądarce (strona NZ z seeda, adres @seed.test, port 3420) pod warunkiem zablokowania w przeglądarce testowej hostów Google (googletagmanager.com, google-analytics.com, googleadservices.com, doubleclick.net, google.com i regionalne domeny Google, z subdomenami) — blokada pokazana, zostaje na wszystkie dalsze testy w przeglądarce; pomiar dowodzony z `window.dataLayer`.
- 2026-12-16, tj (review PR #257): formularz na żywej stronie oferty — odmowa. Dla `kind = experience` z `visible = true` ukrycie (`setLandingSectionVisible(false)`) i usunięcie (`deleteLandingSection`) sekcji odmawiają, gdy zmiana zostawiłaby stronę bez widocznej, poprawnej sekcji `inquiry_form` — komunikat: najpierw przełącz ofertę z powrotem na starą stronę. Ukryte strony experience'ów oraz `page` i `hub` jak dotąd. Ta sama odmowa objęła pole „Section is shown on the page” w edytorze sekcji (`saveLandingSection`), bo inaczej dałoby się ją obejść. Opis PR poprawiony: wywołanie `conversion` Ads nie niesie `page_version` ani `page_slug`, niesie je tylko `SUBMIT_LEAD_FORM`.
- 2026-12-16, tj: accepted, PR #257; removing the form on a live offer page is refused
