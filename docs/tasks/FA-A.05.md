---
id: FA-A.05
title: `packages/core` cz. 1 — silnik zapytań: fazy, historia zdarzeń, wiadomości i kanały
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: chore/fa-a.05-core-inquiry-engine
pr: 265
depends_on: [FA-A.02]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.05 — Silnik zapytań do wspólnego pakietu (cz. 1)

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda zmiana stanu emituje zdarzenie; strażnik na każdej mutacji)
- `docs/03-conventions.md`, `docs/01-architecture.md` — konwencje i architektura
- `docs/adr/0002-monorepo-shared-data-layer.md`, `docs/adr/0003-events-before-screens.md`
- `apps/web/src/lib/inquiries/*` (`state.ts` z `transition()`, `create.ts`, `history.ts`, `brief*.ts`, `qualified.ts`, `trip-*.ts`, `header-trip.ts`, `experience-lookup.ts`) i ich testy
- `apps/web/src/lib/events/*` (`emit.ts`, `types.ts`), `apps/web/src/lib/messages/send.ts`, `apps/web/src/lib/channels/*` (`email.ts`, `whatsapp.ts`, `instagram.ts`, `types.ts`)
- wołający: `apps/web/src/actions/inquiries.ts`, `actions/messages.ts`, `app/api/inquiries/route.ts`, `app/api/webhooks/*`, `app/admin/**`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Nowy panel i stary panel mają zmieniać fazę zapytania, zapisywać historię i wysyłać wiadomości tym
samym kodem. Silnik przechodzi do `packages/core` — przeniesiony, nie skopiowany — a `apps/web`
(strona, webhooki, stary panel) woła go stamtąd. Zachowanie nie zmienia się w niczym: te same 10
statusów, te same zdarzenia, te same maile.

## Jak to ma wyglądać
Bez widocznej zmiany dla użytkownika.

## Zakres
- [ ] Odczyt bieżącego stanu: lista plików silnika i lista wszystkich miejsc, które je importują (do raportu); liczba testów w tych katalogach przed zmianą.
- [ ] Pakiet `@fa/core`: `inquiries/`, `events/`, `messages/`, `channels/` przeniesione przez `git mv` razem z testami; zależność tylko od `@fa/db`, nigdy od `next/*` ani od kodu aplikacji.
- [ ] Miejsca, w których silnik sięga dziś po rzeczy aplikacji (np. adres strony, zmienne środowiskowe, `revalidate`), dostają je jako argument albo przez mały interfejs — lista takich miejsc w raporcie.
- [ ] `apps/web` importuje silnik z `@fa/core`; stare ścieżki znikają (bez plików-przekaźników).
- [ ] Reguła ESLint: `packages/core` nie importuje z `apps/*` ani z `next/*`.
- [ ] Wpis w `docs/01-architecture.md`: co jest w `@fa/core` po tym zadaniu.

## Gotowe, gdy
- [ ] `grep -rnE "from '@/lib/(inquiries|events|messages|channels)" apps/web/src` = 0.
- [ ] Liczba testów silnika po zmianie nie mniejsza niż przed (obie liczby w raporcie); `pnpm turbo run test` zielone.
- [ ] Red proof granicy: celowy import `next/cache` w `packages/core` → `pnpm lint` z błędem (wynik wklejony).
- [ ] Żywa ścieżka lokalnie z flagami fake: nowe zapytanie z formularza → odpowiedź → oferta → link → wpłata testowa; `select type, count(*) from inquiry_events where inquiry_id = …` przed i po zadaniu daje tę samą listę typów zdarzeń w tej samej kolejności (oba wyniki wklejone, zapis w `.fa-proofs/`).
- [ ] Lista tras z `pnpm build` w `apps/web` identyczna jak przed zadaniem.
- [ ] CI na head PR zielone; `pnpm knip` czysty.

## Poza zakresem
- AI (`lib/ai/*`) i link depozytu (`inquiries/deposit*.ts`, `lib/stripe/*`) → FA-A.06.
- Nowe fazy zapytań → FA-A.20. Tu nazwy i liczba statusów zostają.
- Naprawy znalezionych błędów (kopie z Zoho nie trafiają do wątków, `offer-sla` na starych nazwach statusów, weryfikacja podpisu w `email-inbound`) → `docs/deferred-tasks.md`, osobne zadania.
- Przepisywanie tras starego panelu.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Żadnych zmian w bazie, zmiennych środowiskowych ani adresach webhooków.
- Demo wyłącznie z flagami fake (`RESEND_DEV_FAKE=1` itd.), nigdy przez prawdziwego dostawcę; `.env.local` nie jest kopiowany do worktree.
- Merge do `main` = wdrożenie na produkcję gorącej ścieżki (zapytania, wysyłka maili, webhooki): przed merge pokaż tj wynik żywej ścieżki i plan cofnięcia, czekaj na zgodę. Po merge tj sprawdza jedno prawdziwe zapytanie testowe.
- Jeśli przeniesienie wymaga zmiany zachowania (inna kolejność zdarzeń, inny moment wysyłki) — STOP i raport, bez „drobnej poprawki przy okazji”.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
```

## Decyzje techniczne
- 2026-12-17 · Silnik w dwóch PR-ach: tu fazy, zdarzenia, wiadomości i kanały; AI i link depozytu w FA-A.06 · jeden PR na całość byłby nie do przejrzenia na ścieżce, której nie wolno złamać; ten podział idzie wzdłuż zależności (AI i depozyt wołają silnik, nie odwrotnie).
- 2026-12-17 · Przeniesienie bez zmiany zachowania; 10 obecnych statusów zostaje do FA-A.20.
- 2026-12-19 · Kryterium grepa poszerzone do każdego odwołania `@/lib/(inquiries|events|messages|channels)` (także `vi.mock`, `await import`, `import('…').Type`, skrypty `proofs`) · sam `from '…'` widzi 115 ze 179 odwołań.
- 2026-12-19 · Żywa ścieżka porównuje kolejne zdarzenia i wiadomości wiersz po wierszu, nie `count(*)` po typie; najpierw dwa przebiegi na `main`, żeby wykazać powtarzalność · samo zliczenie nie widzi zmiany kolejności.
- 2026-12-19 · Tworzenie linku w Stripe podstawione, wpłata wysłana jako podpisany webhook na prawdziwą trasę · tor nie ma testowego klucza Stripe, a dodanie go to zmiana sekretu.
- 2026-12-19 · `deposit.ts` i `deposit-fallback.ts` przechodzą już tutaj · `history.ts` potrzebuje `isDepositCurrency`, a to czyste funkcje bez wywołań Stripe.
- 2026-12-19 · `packages/db/src/shared/` zostaje na miejscu, wiersz w `docs/deferred-tasks.md` · ten PR dotyczy tylko silnika.
- 2026-12-19 · Ustawienia kanałów wchodzą jako trzeci argument `sendMessage()` (`ChannelConfig`), a kurs EUR i wyłączenie linku jako argument `recordPastPayment()`, oba bez wartości domyślnej · wołający, który ich nie poda, nie skompiluje się · odrzucono: rejestrację ustawień raz na starcie (każda trasa Next ma własną kopię modułu, łatwo o wysyłkę bez konfiguracji).
- 2026-12-19 · Strona buduje oba argumenty w jednym pliku `apps/web/src/lib/core-deps.ts`, wartości czytane w chwili wysyłki jak dotąd · `email-fake.ts`, `fx.ts`, `env.ts` zostają w aplikacji, bo używa ich też kod spoza silnika.
- 2026-12-19 · `messages/*` i `channels/*` nie mają eksportu `browser` w `package.json`, więc import z komponentu klienckiego wywraca build · odrzucono: pakiet `server-only` (nowa zależność; testy i skrypty go nie rozwiązują).
- 2026-12-19 · Typ klienta bazy `DbClient` dodany w `@fa/db/db-client` · `packages/core` nie dostaje wyjątku od granicy Supabase.
- 2026-12-19 · `create.ts` ma własny opis pola `utm` (te same klucze tekstowe) zamiast typu z `utm.ts` · `utm.ts` to kod przeglądarki (localStorage).
- 2026-12-19 · Test dostępu do `inquiry_events` w `packages/db` wstawia wiersz wprost zamiast przez `emitEvent()` · `@fa/db` nie może zależeć od `@fa/core` (zależność w kółko).
- 2026-12-19 · `libphonenumber-js` przeszło z `apps/web` do `packages/core` w tej samej wersji · strona już go nie używa; lockfile dopisany ręcznie i sprawdzony `--frozen-lockfile`, jak w FA-A.02.
- 2026-12-19 · Skrypt żywej ścieżki odrzuca przebieg, w trakcie którego zegar komputera się cofnął · kolejność zdarzeń czytamy po czasie, a zegar WSL cofał się tego dnia o ok. 0,8 s co ~31 s.

## Notatki z realizacji
- 2026-12-17, tj: silnik (fazy + historia, wiadomości + wysyłka, AI, link depozytu) wycinamy do wspólnego pakietu, nigdy nie kopiujemy.
- 2026-12-19, tj: przyjęte po drugim review (PR #265, head 65f9975a). Udowodnione: grep starych ścieżek = 0, testy 3299 → 3304, trzy red proofy granicy core, żywa ścieżka identyczna przed i po (15 zdarzeń, 2 wiadomości), lista tras bez zmian, CI zielone. Test route-attribution wrócił pod src/lib (`.from(` w src/app 108 = main). #267 wciągnięty merge'em z main, na stronach admin/inquiries zmieniły się tylko importy.
