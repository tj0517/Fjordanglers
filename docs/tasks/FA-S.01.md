---
id: FA-S.01
title: Closer — rdzeń bota SMS (stan rozmowy, twarde reguły, odpowiedź modelu) + lokalny test na prawdziwych zapytaniach z bazy; bez wysyłki
stage: S
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.01-closer-core-replay
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 3
owner: tj
---

# FA-S.01 — Closer: rdzeń bota SMS + test na zapytaniach z bazy

**Termin: dziś (13.12.2026). Po akceptacji wyników przez tj od razu FA-S.02 (wysyłka) — tego samego dnia.**

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `src/lib/ai/inquiry-agent.ts`, `draft-reply.ts`, `draft-reply-prompt.ts`, `auto-send.ts`, `auto-send-guards.ts`, `knowledge.ts` — obecny agent mailowy; **reużyj** ładowania wiedzy (`agent_knowledge`), nie kopiuj
- `src/lib/channels/types.ts` (`ChannelAdapter`) — kontrakt kanałów, z którym rdzeń ma być zgodny
- `src/lib/inquiries/brief.ts` — co wiemy z formularza (od PR #240: skill 1/3/5, bez priority i budżetu, telefon wymagany)
- Projekt Claude „Fjordnalgers”: `claude/islandia-kampania-i-domykanie-2026-12-13.md` §1 i §4 — dane, dlaczego to robimy, szkic bota

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Dlaczego
1.11–13.12.2026: 67 zapytań, 13 zaliczek (19%). Po ofercie płaci ok. 54%, ale **tylko 36% zapytań dostaje ofertę** (cena + termin). Przeciek jest między zapytaniem a ofertą: klient milknie po pytaniach doprecyzowujących. Pierwsza odpowiedź agenta (mediana 0 min) → 30% zaliczek, człowieka (mediana 2 h) → 9%. Agent mailowy myli fakty (sezon w Islandii „od czerwca”) i potrafi wysłać 4 maile jednego dnia (Chuck, 8.12). Cel bota: **doprowadzić zapytanie do stanu „gotowe do oferty” krótkimi SMS-ami i oddać rozmowę człowiekowi.**

## Cel
Czysty, testowalny rdzeń `src/lib/closer/`, **niezależny od kanału i numeru** (numer firmowy przez dostawcę SMS albo prywatny telefon tj — to rozstrzyga FA-S.02), oraz lokalny test na **prawdziwych zapytaniach z bazy**: tj widzi, co bot napisałby każdemu z tych klientów, zanim cokolwiek pójdzie do klienta.

## Zakres
- [ ] Odczyt stanu: obecny pipeline agenta (co robi po `inquiry.created`, jak ładuje wiedzę, jak działa judge) — krótki raport w PR.
- [ ] `src/lib/closer/state.ts` — stan rozmowy z zapytania (`brief`, kraj, strona, `trip_length`) + historii wiadomości (wszystkie kanały). Lista „co brakuje do oferty”:
  - day trip: konkretna data (nie tylko miesiąc), liczba wędkarzy, akceptacja widełek ceny; miejsce noclegu, gdy kraj tego wymaga (pickup)
  - multi-day: miesiąc lub daty, liczba dni, liczba wędkarzy, co najważniejsze (gatunek/styl)
- [ ] `src/lib/closer/rules.ts` — **twarde reguły w kodzie, nie w prompcie**, każda z testem i red proof:
  - najwyżej 1 wiadomość bota na 1 wiadomość klienta (nigdy dwie z rzędu bez odpowiedzi klienta, poza przypomnieniem niżej)
  - najwyżej 2 wiadomości bez odpowiedzi klienta: pierwsza + jedno przypomnienie ≥ 20 h później; potem cisza
  - długość ≤ 320 znaków, jedno pytanie na wiadomość (≤ 1 znak „?”)
  - zakaz: deklaracji dostępności przewodnika („is free”, „available on”), obietnic działań („I'll reach out now”, „I'll check now”), linków, cudzysłowów typu „reply X”, słowa „commission”
  - ceny tylko z `agent_knowledge` (widełki z wiedzy kraju/strony); kwota spoza wiedzy → odrzucenie szkicu
  - podpis jako asystent FjordAnglers, nigdy jako „Tymon” ani inna osoba; pierwsza wiadomość mówi wprost, że pisze asystent, a dalej odpisze człowiek
  - cisza nocna wg strefy klienta (z kraju telefonu): 21:00–8:00 brak przypomnień; pierwsza wiadomość po zapytaniu wolno zawsze
- [ ] `src/lib/closer/reply.ts` — jedno wywołanie modelu → `{ action: 'send' | 'handoff' | 'wait', text?, extracted: {...}, handoffReason? }` (structured output, walidacja zod). Model: ten sam co agent mailowy (z env), z możliwością podmiany w symulatorze.
- [ ] Przekazanie człowiekowi (`handoff`) gdy: komplet danych do oferty; sprzeciw co do ceny; skarga/problem; prośba o telefon/rozmowę; prośba o kontakt do przewodnika; gotowość do płatności; pytanie spoza wiedzy; niepewność modelu. Po `handoff` bot milknie w tym wątku.
- [ ] Test na bazie `scripts/closer-replay.ts` (`pnpm closer:replay`):
  - bierze prawdziwe zapytania z bazy (domyślnie ostatnie 30 dni, filtr `--country`, `--id`), tylko SELECT
  - dla każdego: co bot wysłałby jako pierwszy SMS (z danych formularza), a potem odtwarza prawdziwe odpowiedzi klienta z `messages` po kolei i pokazuje, co bot odpisałby na każdą z nich, kiedy zrobiłby `handoff` i dlaczego
  - obok pokazuje, co naprawdę wysłaliśmy wtedy my / agent mailowy
  - wynik: czytelny plik markdown `scripts/closer-replay/out/<data>.md` (gitignore) — zapytanie po zapytaniu, z oznaczeniem złamań reguł przed filtrem
  - dane osobowe w raporcie: tylko imię klienta, bez e-maili i telefonów
- [ ] Tryb ręczny: `pnpm closer:replay --id <inquiry> --chat` — tj pisze jako klient tego zapytania i widzi odpowiedzi bota na żywo.
- [ ] Nic nie jest wysyłane, nic nie jest zapisywane do bazy w tym zadaniu.

## Gotowe, gdy
- [ ] Testy jednostkowe reguł: każda reguła z red proof (szkic łamiący regułę odrzucony / akcja zablokowana).
- [ ] `pnpm closer:replay` na zapytaniach z ostatnich 30 dni: **0 złamań twardych reguł** po filtrze `rules.ts`; raport pokazany tj, tabela (zapytanie · kraj · liczba wiadomości bota · akcja końcowa · powód handoff · złamania przed filtrem) wklejona w PR.
- [ ] tj przeczytał raport i zaakceptował treść — dopiero wtedy FA-S.02.
- [ ] Rdzeń nie importuje niczego z `src/lib/channels/*` implementacji (tylko typy) — sprawdzone testem lub regułą eslint.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` zielone; CI na head PR zielone — lista wklejona.

## Poza zakresem
- Wysyłka, kanał, podpięcie pod nowe zapytania → **FA-S.02** (dziś, po akceptacji raportu).
- Poprawki agenta mailowego (fakty o sezonie, limit maili dziennie) — tylko wpis do `docs/deferred-tasks.md`.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed napisaniem promptu bota: pokaż tj listę faktów, które bot będzie podawał (sezony, widełki cen per kraj) z `agent_knowledge` — tj potwierdza, że są aktualne.
- Klucze API tylko z `.env.local`. Do produkcyjnej bazy wyłącznie odczyt (SELECT), żadnych zapisów.
- Raporty z danymi klientów nie trafiają do repo (gitignore).

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
pnpm closer:replay
```

## Notatki z realizacji
- **2026-12-13, tj:** bot ma działać niezależnie od tego, czy wysyła z numeru firmowego, czy z telefonu tj — dlatego rdzeń bez kanału, a kanał w FA-S.02. Test lokalnie na prawdziwych zapytaniach z bazy, wdrożenie tego samego dnia (bez tygodnia „shadow”).
- **2026-12-13, tj — zmiana zakresu:** najpierw ARCHITEKTURA, nie gotowy bot. Bez zmian w `agent_knowledge` na produkcji, bez finalnego promptu i bloku reguł SMS (zostają placeholderami do edycji przez tj: `src/lib/closer/config/{prompt,rules,sms-rules}.ts`). Źródło wiedzy jako interfejs (`loadCloserKnowledge`), kanał jako `ChannelAdapter` (konsola teraz, SMS stub), punkty podpięcia za `CLOSER_SMS_ENABLED=off` — tylko zdarzenia `closer.*`, nic nie jest wysyłane. Replay i `--chat` sprawdzają, że rura działa, nie jakość odpowiedzi.
- **2026-12-13, tj — reguły SMS: opcja 1.** Blok reguł SMS to rodzaj `sms_rules` w `agent_knowledge` (migracja `20261213010000`, jeden aktywny, globalny), edytowany w `/admin/knowledge`; zmiana działa od następnej tury, bez wdrożenia. Wpis startowy = dotychczasowy szkic (PLACEHOLDER, tj przepisuje). Agent mailowy go nie czyta (`loadKnowledge` zwraca go w osobnym polu). Plik `config/sms-rules.ts` usunięty.
