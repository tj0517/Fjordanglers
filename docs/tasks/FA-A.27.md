---
id: FA-A.27
title: Prośba do przewodnika o day trip z karty zapytania
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.27-guide-request-from-card (code) · feat/fa-a.27-guide-request-db (migration)
pr: [306, 307]
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 4
owner: tj
---

# FA-A.27 — Prośba do przewodnika z karty

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `guide_requests`, `apps/web/src/lib/guide-requests/*` — dzisiejsze prośby przez aplikację przewodników (push, WhatsApp link)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Z karty zapytania tj pyta przewodnika o wolny termin na day trip przez aplikację przewodników, bez wychodzenia z panelu. Odpowiedź przewodnika wraca do karty.

## Jak to ma wyglądać
Na karcie przycisk „Zapytaj przewodnika” → wybór przewodnika (pierwszy wybór na górze, z FA-A.10), daty z zapytania, notatka → wyślij. W wątku: „Prośba wysłana do Josha · czeka” → „Josh: wolny 10.02”. Domyślnie przez aplikację, obok ręczna opcja (link WhatsApp).

## Zakres
- [ ] Wysłanie prośby przez istniejącą logikę `guide_requests` (przez `@fa/core`).
- [ ] Faza → Waiting guide przez `transition()`; odpowiedź przewodnika jako zdarzenie w karcie.

## Gotowe, gdy
- [ ] Test e2e: wysłanie prośby z karty → wiersz `guide_requests`, faza Waiting guide, zdarzenie z osobą.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Wyjazdy wielodniowe z ofertą przewodnika → O-68, poza planem. Zmiany w aplikacji przewodników.

## Bramki STOP
- Brak.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne
- 2026-12-21 · Logika wysyłki przeniesiona do `@fa/core/guide-requests/{send,token,text}.ts` (token, create/withdraw, wycofanie innych otwartych próśb, tekst wa.me, fakty, numer przewodnika); stary panel woła `sendGuideRequest(via 'whatsapp', withoutNumber 'refuse')` — zachowuje się jak przedtem · jedna ścieżka dla obu paneli · odrzucone: kopia w apps/admin.
- 2026-12-21 · Kanał: `whatsapp` tylko gdy przewodnik ma numer i wybrano WhatsApp, inaczej `app` (`withoutNumber: 'app'`) · zgodnie z zakresem · odrzucone: odmowa jak w starym panelu.
- 2026-12-21 · Push przez stronę: nowa trasa `/api/guide-request-push` (panel→site Bearer jak FA-A.26), panel wysyła requestId + ścieżkę `/r/<token>`, strona sprawdza sha256 tokenu z zapisanym hashem, sama buduje tekst pusha i nie loguje ścieżki; wywołanie w `after()`, błąd nigdy nie psuje wysyłki · klucze VAPID tylko na stronie · odrzucone: strona tworzy prośbę (token musiałby wrócić przez stronę), wysyłanie gotowego tekstu pusha z panelu.
- 2026-12-21 · Faza: `applyGuideRequest()` (te same fazy „z”, aktor system) wołane wprost z akcji, bez `AI_PHASE_ENABLED`; błąd fazy nie cofa prośby — zwraca ostrzeżenie · zakres mówi „faza się zmienia” · odrzucone: `markWaitingForGuide` (bramka AI).
- 2026-12-21 · Daty: nowa funkcja `set_inquiry_requested_dates` (w migracji #306, `SECURITY DEFINER`, `search_path = ''`, tylko `service_role`) zapisuje `inquiries.requested_dates` i `inquiry.brief_updated` z `fields: ['requested_dates']` w jednej transakcji; te same daty → `false`, bez zdarzenia; `@fa/core/inquiries/requested-dates.ts` woła ją przez `.rpc(` · CLAUDE.md zasada 5, uwaga tj z review 1 (2026-12-21) · odrzucone: zapis + zdarzenie w dwóch wywołaniach z kompensacją (pierwsza wersja).
- 2026-12-21 · Numer migracji 20261221180000 (było 20261221120000, potem 20261221130000, potem 20261221170000) · na `main` weszły FA-A.29 (20261221120000, ten sam numer → `schema_migrations_pkey` w CI) i FA-A.16 (20261221160000 i 20261221170000, już na prod), a `db push` w `deploy-db.yml` odrzuca numer starszy od ostatniego na prod; treść SQL bez zmian, zgoda tj 2026-12-21 · odrzucone: `--include-all` w workflow.
- 2026-12-21 · Notatka: tylko w tekście wa.me (osobny akapit przed podpisem), max 500 znaków, nigdzie nie zapisywana; przy „through the app” pole jest wyłączone, a serwer ją pomija.
- 2026-12-21 · Picker: przewodnicy z potwierdzonym `first_choice_locations`, którego wartość (bez wielkości liter i akcentów) zawiera się w miejscu zapytania lub odwrotnie — miejsca: `trip_location` AI (części po przecinku), region i kraj doświadczenia, `trip_country`; na górze w grupie „First choice for this location”, reszta alfabetycznie · tylko potwierdzone fakty · odrzucone: wartości proponowane.
- 2026-12-21 · Wątek: zdarzenia w „History”; nazwa przewodnika z `payload.guide_id` (karta rozwiązuje teraz też te id); „· waiting” znika, gdy ta prośba ma `guide.request_answered` lub `guide.request_withdrawn`; „available <daty>” bierze obecne `requested_dates` zapytania (zdarzenie prośby nie zapisuje dat, a strona `/r/` też pokazuje bieżące daty).
- 2026-12-21 · Testowy serwer strony z poprzedniego zadania (port 3431, pid 1284280) zatrzymany za zgodą tj, żeby e2e mogło wystartować.

## Notatki z realizacji
- 2026-12-16, tj: pytania do przewodników domyślnie przez aplikację, z ręczną opcją obok.
- 2026-12-21, tj: Guide without app and without WhatsApp number: the request is created, the phase moves, I get the link to pass on myself.
- 2026-12-21, tj: The request's channel in that case: a new value `app` (migration PR first, code PR after).
- 2026-12-21, tj: The note goes only into the WhatsApp message text.
- 2026-12-21, tj: Dates are editable in the dialog; a change updates the inquiry.
- 2026-12-21, tj: Start when a pipeline frees up.
- 2026-12-21, tj (review 1): podgląd przyjęty bez uwag; daty i ich zdarzenie mają być jedną transakcją — nowa funkcja w migracji #306; flaky `card-offer.test.ts` naprawiam osobnym PR, tylko jeśli znów będzie czerwony; dopisać wyjście `wf-pipe` do raportu.
- 2026-12-23: zamknięte (tj). PR #307 na produkcji od 2026-12-22, podgląd przyjęty 21.12.
