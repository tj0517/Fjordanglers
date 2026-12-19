---
id: FA-A.06
title: `packages/core` cz. 2 — AI przy zapytaniu i link do zaliczki
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: chore/fa-a.06-core-ai-deposit
depends_on: [FA-A.05]
blocked_by_questions: []
touches_db: false
touches_prod: true
pr: 270
estimate_h: 7
owner: tj
---

# FA-A.06 — Silnik do wspólnego pakietu (cz. 2): AI i link do zaliczki

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (pieniądze w całkowitych centach; żywa ścieżka)
- `docs/03-conventions.md`, `docs/adr/0004-money-in-cents-frozen-fx.md`
- `apps/web/src/lib/ai/*` (`inquiry-agent.ts`, `draft-reply*.ts`, `judge-reply.ts`, `auto-send*.ts`, `extract-trip.ts`, `knowledge.ts`, `draft-deposit-link.ts`) i testy
- `apps/web/src/lib/inquiries/deposit*.ts`, `apps/web/src/lib/stripe/*` (`client.ts`, `product-details.ts`), webhook Stripe w `apps/web/src/app/api/webhooks/`
- `packages/core` po FA-A.05 — wzorzec granic i przekazywania zależności
- `apps/web/src/actions/ai.ts`, `actions/inquiries.ts` — wołający

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Druga połowa silnika: przygotowanie odpowiedzi przez AI (z oceną i regułami samodzielnej wysyłki)
oraz tworzenie linku do zaliczki. Po tym zadaniu nowy panel może robić to samo co stary, jednym
kodem. Zachowanie się nie zmienia: te same reguły wysyłki agenta, te same kwoty, ten sam webhook.

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkownika.

## Zakres
- [ ] Odczyt bieżącego stanu: lista plików AI i depozytu, ich importerów i zmiennych środowiskowych, które czytają (same nazwy) — do raportu; liczba testów przed zmianą.
- [ ] `@fa/core`: `ai/`, `stripe/` i tworzenie linku depozytu przeniesione przez `git mv` razem z testami (`inquiries/deposit*` jest już w `@fa/core` po FA-A.05).
- [ ] Trasa webhooka Stripe zostaje w `apps/web`; logika, którą woła, jest w `@fa/core`.
- [ ] `apps/web` importuje z `@fa/core`; stare ścieżki znikają.
- [ ] Konfiguracja (klucze, model, limity wysyłki) wchodzi do pakietu przez jeden jawny punkt, nie przez czytanie `process.env` w wielu plikach — lista zmiennych bez wartości w raporcie.

## Gotowe, gdy
- [ ] `grep -rnE "from '@/lib/(ai|stripe)" apps/web/src` = 0 oraz brak importów `inquiries/deposit` spoza `@fa/core`.
- [ ] Liczba testów AI i depozytu po zmianie nie mniejsza niż przed; `pnpm turbo run test` zielone.
- [ ] Żywa ścieżka lokalnie z flagami fake: zapytanie → odpowiedź agenta (model udawany) → oferta → link → wpłata testowa → status `paid`; kwota zaliczki w bazie w centach równa kwocie z linku (zapytanie i wynik wklejone, zapis w `.fa-proofs/`).
- [ ] Reguły samodzielnej wysyłki bez zmian: istniejące testy `auto-send*` przechodzą bez edycji asercji (diff testów pokazuje tylko ścieżki importów).
- [ ] Lista tras z `pnpm build` w `apps/web` identyczna jak przed zadaniem; CI zielone; `pnpm knip` czysty.

## Poza zakresem
- Draft na żądanie ze wskazówką tj → FA-A.24. Szkic oferty i zapis danych oferty → FA-A.26.
- AI ustawiająca fazę i podsumowanie → FA-A.21.
- Bot i agent na potwierdzonych danych zamiast `agent_knowledge` → FA-A.19.
- Stripe Connect (FA-M.17–M.22) — wstrzymane przez tj.
- Zmiana modelu, promptów, progów oceny.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Żadnych zmian zmiennych środowiskowych, kluczy Stripe ani adresu webhooka Stripe.
- Demo wyłącznie z flagami fake i trybem testowym; nigdy prawdziwy Stripe, Resend ani model na danych klientów. `.env.local` nie jest kopiowany do worktree.
- Merge do `main` = wdrożenie na produkcję ścieżki płatności: przed merge pokaż tj wynik żywej ścieżki i plan cofnięcia, czekaj na zgodę. Po merge tj sprawdza, że link do zaliczki tworzy się w starym panelu.
- Jakakolwiek różnica w kwotach, walucie albo treści zdarzeń płatności względem `main` — STOP i raport.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
```

## Decyzje techniczne
- 2026-12-17 · Webhook Stripe zostaje w `apps/web` · adres webhooka jest ustawiony u dostawcy; przeniesienie trasy do drugiej aplikacji wymagałoby zmiany adresu na produkcji bez żadnej korzyści · odrzucono: webhooki w `apps/admin`.
- 2026-12-17 · Bez zmian w promptach i regułach — to zadanie przenosi kod; dopracowanie bota to osobny temat tj.
- 2026-12-19 · Klucz Anthropic, dzienny limit, kanały, adres strony i klient Stripe wchodzą jako argumenty bez wartości domyślnej, a `core-deps.ts` czyta je w chwili użycia · wzór z FA-A.05; brak ustawienia wychodzi przy kompilacji · odrzucono: odczyt `process.env` w pakiecie.
- 2026-12-19 · Klient Stripe w `core-deps.ts` powstaje przy pierwszym użyciu · plik importują też formularz zapytania i poczta przychodząca, a one nie mogą zależeć od Stripe · odrzucono: tworzenie przy ładowaniu modułu (bez klucza wywracało trasy, które Stripe nie używają).
- 2026-12-19 · `createDepositLink` dostaje aktora i klienta bazy w argumentach; `requireAdmin()` i `revalidatePath` zostają w akcji · strażnik należy do aplikacji · odrzucono: sprawdzanie uprawnień w pakiecie.
- 2026-12-19 · `updateDepositLinkDetails` zwraca `changed` · akcja pomija odświeżenie strony przy tych samych wartościach, tak jak dotąd · odrzucono: odświeżanie zawsze.
- 2026-12-19 · `./ai/*` i `./stripe/*` bez eksportu `browser`, wyjątek `stripe/product-details` · import w komponencie klienckim wywraca build · odrzucono: pakiet `server-only` (nowa zależność).
- 2026-12-19 · `@anthropic-ai/sdk` znika z `apps/web`, `stripe` zostaje (typ w trasie webhooka) · knip zgłasza nieużywaną zależność · odrzucono: trzymanie SDK dla jednego skryptu z `scripts/proofs/`, który bierze go teraz z pakietu.

## Notatki z realizacji
- 2026-12-17, tj: agent mailowy odpisuje sam jak dziś, do czasu dopracowania bota.
- 2026-12-19, zaakceptowane przez tj po pierwszym review (PR #270, head 4c805661). Udowodnione: brak odwołań do starych ścieżek, testy 3450 → 3454 bez zmiany istniejących asercji, oba red proofy, żywa ścieżka identyczna przed i po (zaliczka 36000 EUR w bazie i w argumentach Stripe), 99 tras bez zmian, CI zielone. Niesprawdzone: prawdziwe wywołania Stripe, Resend i Anthropic; tj sprawdza link do zaliczki na produkcji po merge'u.
