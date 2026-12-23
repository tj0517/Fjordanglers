---
id: FA-7.10
title: Pomiar i gclid na stronach /iceland/* (przed startem kampanii IS – Landingi 2027)
stage: 7
status: done
difficulty: M
model: opus
model_approved:
effort:
agent: fa-web
branch: fix/iceland-landing-measurement
pr: 245
depends_on: [FA-7.01, FA-7.04, FA-7.07, FA-7.08]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h:
owner: tj
---

# FA-7.10 — Pomiar i gclid na stronach /iceland/* (przed startem kampanii IS – Landingi 2027)

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `src/app/(hub)/[destination]/[page]/page.tsx`, `preview/page.tsx` — trasa publiczna i podgląd admina
- `src/components/landing/*` — widok strony z sekcji i formularze `inquiry_form` / `plan_form` / `suggestion`
- `src/lib/web-events.ts`, `src/app/api/events/route.ts` — telemetria `web_events`
- `src/components/analytics/{WebEventTracker,GclidCapture}.tsx`, `src/lib/{gclid,first-touch,gtag}.ts` — wzorzec z `/experiences/*`
- `src/lib/seo/hub-jsonld.ts`, `faq-jsonld.ts`, `offer-jsonld.ts` (`serializeJsonLd`) — wzorzec JSON-LD hubów

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Od 14.12 kampania Google Ads „IS – Landingi 2027” kieruje ruch na `/iceland/trips` (`suggestion`),
`/iceland/day-trips` i `/iceland/salmon-day` (`inquiry_form`) oraz `/iceland/multi-day` (`plan_form`).
Kampania nie wystartuje, dopóki pomiar na tych stronach nie działa: `page_view`, `form_open` /
`form_submit` z `form_type`, atrybucja zapytania (gclid first-touch, `landing_path`, `page_slug`,
`first_referrer_host`, `utm`, `trip_country`), konwersja „Lead form (direct) (1)”, podgląd bez pomiaru,
JSON-LD (BreadcrumbList, FAQPage).

## Zakres
- [x] Odczyt bieżącego stanu: kod tras i formularzy, `web_events` / `inquiries` na prod (SQL), curl apex/www/AdsBot, sitemap, ld+json na prod, logi Vercela
- [x] `page_view` na każdej publicznej `/iceland/<slug>` (WebEventTracker, jak hub i `/experiences/*`)
- [x] `form_open` i `form_submit` z `form_type` i `path` dla 3 typów formularzy (`form_step_*` bez zmian)
- [x] Atrybucja: każdy z 3 formularzy tworzy zapytanie z gclid / landing_path / page_slug / first_referrer_host / utm (było już w kodzie — potwierdzone testami)
- [x] Konwersja Ads po udanym wysłaniu każdego z 3 formularzy (było już w kodzie, `trackSubmitLeadForm`) — nie z podglądu
- [x] Podgląd (`/preview`) nie wysyła `web_events` ani tagu konwersji
- [x] Dostępność apex / www / AdsBot / Googlebot — zbadane; 307 → 308 zmienia tj w Vercelu (decyzja 2026-12-14)
- [x] Sitemap — sprawdzona na żywo, poprawna, bez zmian
- [x] JSON-LD: BreadcrumbList na 4 stronach, FAQPage gdzie widoczna sekcja FAQ (decyzja tj 2026-12-14)

## Gotowe, gdy
- [ ] Po otwarciu każdej z 4 stron z `?gclid=test-<slug>` jest wiersz `page_view` z `path = '/iceland/<slug>'` (SQL + wynik) — runda 2, po deployu
- [ ] Na każdej z 4 stron otwarcie i wysłanie formularza daje `form_open` i `form_submit` z właściwym `form_type` (SQL + wynik) — runda 2
- [ ] 4 testowe zapytania w `inquiries` (`angler_name` od `TEST`) z `gclid = 'test-<slug>'`, `landing_path`, `page_slug`, `trip_country = 'Iceland'`; po weryfikacji `cancelled` — runda 2, STOP przed wysłaniem i przed anulowaniem
- [ ] `/iceland/<slug>/preview` nie dodaje wierszy do `web_events` (SQL przed/po) — runda 2
- [ ] Tag konwersji: log sieci / Tag Assistant po wysłaniu każdego z 3 typów formularzy — runda 2
- [x] `curl -sI` (i AdsBot) dla 4 stron na apex i www — www 200; apex 307 → www (308 ustawia tj w Vercelu)
- [x] Red proofs: test, który pada bez poprawki, a przechodzi po niej (10 testów)
- [x] Sitemap: 4 adresy `/iceland/<slug>`, żaden `/iceland</loc>`
- [ ] `grep -c 'application/ld+json'` przed (1–2, tylko globalne WebSite/Organization) i po (> 0 z Breadcrumb/FAQ); Rich Results bez błędów — „po" w rundzie 2

## Poza zakresem
- Stare oferty `/experiences/*iceland*` (301, archiwizacja, sitemap) — FA-7.09
- Treść sekcji (`landing_sections`), wygląd, ceny, kampania w Google Ads
- Schemat `web_events` (bez identyfikatorów klikania z założenia) — nie zmieniony
- Konfiguracja tagów / GTM poza kodem formularzy landingów
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- deploy na produkcję — tj (merge i deploy robi tj)
- każda zmiana w `landing_sections` / `landing_pages` — tj
- każda zmiana konfiguracji tagów / GTM poza kodem formularzy landingów — tj
- testowe zapytania na prod: adres e-mail podaje tj przed wysłaniem; drugi STOP przed ustawieniem `cancelled` (zwykłą ścieżką statusu, nigdy DELETE)
- przekierowanie apex 307 → 308 — tj zmienia sam w Vercelu

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Notatki z realizacji
- Wszystkie 3 formularze już wysyłały gclid / utm / first touch / page_slug i wołały `trackSubmitLeadForm`; brakowało `page_view`, `form_open`/`form_submit` w `web_events` i wyłączenia pomiaru w podglądzie (prod 14.12: 34 + 29 + 13 + 12 wierszy `form_step_*` z `/preview`).
- `web_events_step_fields_check` wiąże `step` ze zdarzeniami kroków; `form_type` bez `step` przechodzi — schemat bez zmian. Nieaktualny COMMENT kolumny → deferred.
- Błąd znaleziony testami: `sendWebEvent` wołał `navigator.sendBeacon` bez sprawdzenia; wyjątek z telemetrii w `try` formularza zamieniał przyjęte zapytanie w „error". Zdarzenia formularza idą teraz tylko beaconem (jak `form_step_*`) i nie rzucają.
- Logi Vercela (24 h): brak błędów HTTP dla day-trips / multi-day; przyczyna wcześniejszego błędu przy zewnętrznym fetchu nieustalona. Apex: `redirectStatusCode: null` (domyślne 307).
- 2026-12-23: zamknięte (tj). Prod: `page_view`, `form_open` i `form_submit` są dla wszystkich 4 stron, 7 z 7 zapytań z `/iceland/*` ma gclid, od 15.12 brak zdarzeń z `/preview`. Niesprawdzone przy zamknięciu: tag konwersji i Rich Results.
