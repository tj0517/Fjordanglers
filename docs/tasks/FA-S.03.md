---
id: FA-S.03
title: Closer w main, wyłączony — gałąź FA-S.02 doprowadzona do main, domyślnie nic nie robi
stage: S
status: dropped
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-s.02-closer-sms-channel
depends_on: []
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-S.03 — Closer w main, wyłączony

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/05-agent-operations.md` §3 — bramki STOP, kolejność migracja → kod
- `docs/tasks/FA-S.01.md`, `docs/tasks/FA-S.02.md` — co Closer robi i jakie pytania blokują wysyłkę
- gałąź `feat/fa-s.02-closer-sms-channel` — 62 pliki względem `main` (stan 17.12.2026); zmienia m.in. `src/app/api/inquiries/route.ts`, `src/app/api/webhooks/email-inbound/route.ts`, `src/lib/env.ts`, `vercel.json`, dodaje `src/app/api/webhooks/twilio-sms/route.ts` i 3 migracje (`20261213010000`, `20261214000000`, `20261214010000`)
- `src/lib/env.ts` na gałęzi — `CLOSER_SMS_ENABLED` (domyślnie `off`), `CLOSER_CHANNEL` (domyślnie `console`), `EMAIL_AGENT_NIGHT_REPLIES` (domyślnie `on`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Kod Closera ma być w `main`, zanim repo zostanie przełożone na dwie aplikacje (FA-A.01), żeby 62 pliki
nie czekały na gałęzi przez przenosiny. Po merge nic się nie zmienia dla klienta ani dla tj: bez
ustawionych zmiennych Closer nie woła modelu, nie zapisuje zdarzeń i nie wysyła niczego. Włączenie
wysyłki to osobna decyzja i osobne zadanie (FA-S.02, blokowane przez O-SMS-1, O-SMS-2).

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkownika.

## Zakres
- [ ] Odczyt bieżącego stanu: `git rev-list --left-right --count origin/main...origin/feat/fa-s.02-closer-sms-channel`, lista plików z `git diff --name-only`, lista konfliktów po próbnym merge `main` do gałęzi (do raportu).
- [ ] Gałąź zaktualizowana do bieżącego `main` (merge `main` do gałęzi, bez rebase historii opublikowanej).
- [ ] Sprawdzone i pokazane w raporcie: przy domyślnych wartościach zmiennych oba haki (nowe zapytanie, wiadomość przychodząca) wracają przed jakimkolwiek odczytem bazy i przed wywołaniem modelu.
- [ ] Trasa `api/webhooks/twilio-sms` bez skonfigurowanego Twilio odrzuca każde żądanie (bez zapisu do bazy).
- [ ] Zmiana w `vercel.json` opisana w raporcie: co dodaje i czy przy `off` cron cokolwiek robi.
- [ ] Trzy migracje przechodzą `supabase db reset` i `db diff --local` jest pusty.

## Gotowe, gdy
- [ ] `pnpm test run` zielone, w tym test: `CLOSER_SMS_ENABLED` nieustawione → 0 wywołań klienta modelu i 0 wierszy `closer.*` w `inquiry_events` po utworzeniu zapytania i po wiadomości przychodzącej (nazwa testu w raporcie).
- [ ] Red proof wyłącznika: ten sam test z `CLOSER_SMS_ENABLED=on` i `CLOSER_CHANNEL=console` pokazuje wywołanie i zdarzenie — czyli test naprawdę rozróżnia stany.
- [ ] Red proof webhooka: żądanie bez poprawnego podpisu Twilio → 4xx i 0 nowych wierszy w `messages` (test wskazany w raporcie).
- [ ] Żywa ścieżka lokalnie z flagami fake (`RESEND_DEV_FAKE=1` itd.): zapytanie → oferta → depozyt przechodzi tak samo jak na `main` (zapis z `.fa-proofs/`).
- [ ] CI na head PR zielone — lista jobów wklejona.
- [ ] Po wdrożeniu (wkleja tj albo odczyt SELECT): liczba zdarzeń `closer.*` w `inquiry_events` z ostatnich 24 h = 0.

## Poza zakresem
- Włączenie wysyłki, numer, zgody SMS, test na telefonie tj → FA-S.02.
- Reguła „powiadomienie, po 5 minutach odpowiedź” i losowe opóźnienie odpowiedzi → osobne zadanie po dopracowaniu bota.
- Gałąź `feat/fa-s.02-sms-consent` → FA-S.02.
- Poprawki treści odpowiedzi bota.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod: decyzja tj (`docs/05-agent-operations.md` §3).
- Żadnych zmiennych Twilio ani `CLOSER_*` w Vercelu w tym zadaniu. Jeśli build ich wymaga — STOP i raport.
- Demo wyłącznie z flagami fake, nigdy przez prawdziwego dostawcę; `.env.local` nie jest kopiowany do worktree.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run && pnpm build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-17 · Closer wchodzi do `main` jako sam kod z wyłącznikiem `off`, przed FA-A.01 · pytania o numer i zgody dotyczą wysyłki, nie obecności kodu; 62 pliki na gałęzi kolidowałyby z przenosinami całego `src/` · odrzucono: dołożenie Closera dopiero po przenosinach (ręczne przepisywanie ścieżek w 62 plikach).

## Notatki z realizacji
- 2026-12-16, tj: Closer wrzucamy przed wycięciem silnika („tak” na pytanie albo–albo; przyjęte: wyłączony do `main` przed cięciem, powiedziane tj wprost, bez sprzeciwu).
- 2026-12-18, tj: zmiana planu — Closer (SMS) budowany od zera. #242 i #243 odłożone na stałe: bez merge i bez rebase; FA-S.03 porzucone. FA-A.01 nie czeka na nic i rusza z przenosinami od razu.
