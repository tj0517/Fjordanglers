---
id: FA-S.01
title: Closer — rdzeń bota SMS (stan rozmowy, twarde reguły, odpowiedź modelu) + lokalny symulator ze scenariuszami; bez bramki SMS, bez wysyłki
stage: S
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.01-closer-core-sim
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 10
owner: tj
---

# FA-S.01 — Closer: rdzeń bota SMS + symulator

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
Czysty, testowalny rdzeń `src/lib/closer/`, **niezależny od kanału i numeru** (numer firmowy przez dostawcę SMS albo prywatny telefon tj — to rozstrzyga FA-S.02), oraz symulator w terminalu, który pozwala ocenić bota na prawdziwych przypadkach **zanim** cokolwiek zostanie wysłane do klienta.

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
- [ ] Symulator `scripts/closer-sim/` (`pnpm closer:sim`):
  - tryb ręczny: wybór scenariusza, tj pisze jako klient w terminalu, widzi odpowiedź bota, `extracted`, akcję i złamane reguły
  - tryb automatyczny (`--auto`): drugi model gra klienta wg persony ze scenariusza; po rozmowie sprawdzarka liczy złamane reguły i czy `handoff` padł we właściwym momencie; wynik tabelą + JSON do `scripts/closer-sim/results/` (gitignore)
  - scenariusze jako JSON w `scripts/closer-sim/scenarios/` — co najmniej 15, z prawdziwych wątków (bez danych osobowych: imiona zmienione, bez e-maili i telefonów), m.in.: klient z marcem w Islandii (sezon), dwa okna dat + nocleg (Chuck), szok cenowy (budżet 500 USD), chce pół dnia, nocleg w Vík / daleko od Reykjavíku, NZ z noclegiem w Queenstown, ktoś pyta o kontakt do przewodnika, gotowy płacić od razu, klient milknie po 1. wiadomości, grupa 6 osób, rodzic z dzieckiem, rejsowiec (statek), multi-day lodge, Chile day trip, klient pisze po niemiecku
  - wiedza: domyślnie odczyt `agent_knowledge` z lokalnej bazy; flaga `--knowledge <plik>` do testu na eksporcie
- [ ] Nic nie jest wysyłane, nic nie jest zapisywane do bazy w tym zadaniu.

## Gotowe, gdy
- [ ] Testy jednostkowe reguł: każda reguła z red proof (szkic łamiący regułę odrzucony / akcja zablokowana).
- [ ] `pnpm closer:sim --auto` na wszystkich scenariuszach: **0 złamań twardych reguł** po filtrze `rules.ts`; tabela wklejona w PR (scenariusz · liczba wiadomości · akcja końcowa · czy handoff we właściwym momencie · złamania przed filtrem).
- [ ] 3 pełne transkrypcje w PR (Chuck, marzec w Islandii, szok cenowy).
- [ ] Rdzeń nie importuje niczego z `src/lib/channels/*` implementacji (tylko typy) — sprawdzone testem lub regułą eslint.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` zielone; CI na head PR zielone — lista wklejona.

## Poza zakresem
- Wybór numeru/dostawcy, adapter SMS, webhook, zapis do `messages` → **FA-S.02**.
- Podpięcie pod nowe zapytania, wyłącznik w env, wyciszenie agenta mailowego przy aktywnej rozmowie SMS, powiadomienie tj przy `handoff` → **FA-S.03**.
- Poprawki agenta mailowego (fakty o sezonie, limit maili dziennie) — tylko wpis do `docs/deferred-tasks.md`.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed napisaniem promptu bota: pokaż tj listę faktów, które bot będzie podawał (sezony, widełki cen per kraj) z `agent_knowledge` — tj potwierdza, że są aktualne.
- Klucze API tylko z `.env.local`; symulator nigdy nie łączy się z produkcyjną bazą.
- Scenariusze bez danych osobowych — przed commitem pokaż tj listę scenariuszy.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
pnpm closer:sim --auto
```

## Notatki z realizacji
- **2026-12-13, tj:** bot ma działać niezależnie od tego, czy wysyła z numeru firmowego, czy z telefonu tj — dlatego rdzeń bez kanału, a kanał w FA-S.02. Najpierw test lokalny, potem bramka.
