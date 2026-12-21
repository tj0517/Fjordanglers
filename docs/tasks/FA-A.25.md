---
id: FA-A.25
title: Follow-upy — licznik ciszy, przypomnienia, powrót Odłożonych w terminie klienta
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.25-follow-ups
pr: 302
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.25 — Follow-upy

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- crony w `apps/web/src/app/api/cron/*` (`offer-sla` jako wzorzec), `vercel.json`
- FA-A.20 (Odłożone, data powrotu), FA-A.22, FA-A.23

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
System pilnuje każdego deala: pokazuje, ile dni trwa cisza po każdej stronie, przypomina, kiedy trzeba się odezwać, i przywraca Odłożone w dniu podanym przez klienta.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-21:
- Kto i po co: trzech założycieli w nowym panelu admina, żeby żaden deal nie utknął w ciszy.
- Lista zapytań: na górze sekcja „Do odezwania się dziś (N)”. Są w niej otwarte deale, których cisza przekroczyła próg dla ich fazy, oraz Odłożone, które wróciły dziś, z dopiskiem „klient prosił o kontakt dziś”. Każdy otwarty wiersz pokazuje „cisza klienta: 4 dni” i/lub „cisza przewodnika: 2 dni”.
- Karta: te same liczniki w nagłówku. Historia karty pokazuje systemowy wpis o powrocie, np. „Postponed → Offer presented”.
- Odłożone: co rano (ok. 6–7 czasu polskiego) każde zapytanie, którego data powrotu to dziś lub wcześniej, wraca do fazy, w której było przed odłożeniem.
- Co znaczy licznik ciszy: „cisza klienta” liczy dni od NASZEJ ostatniej wiadomości do klienta, na którą klient nie odpowiedział. Widać go tylko wtedy, gdy czekamy na klienta; gdy klient napisał ostatni i to my jesteśmy winni odpowiedź, licznika klienta nie ma (to pokrywa istniejące „waiting for us”). Strona przewodnika działa tak samo: dni od naszej ostatniej wiadomości do przewodnika bez odpowiedzi przewodnika.
- Progi „Do odezwania się dziś” wg fazy: New — od razu (już jest „waiting for us”); Collecting info — klient milczy 2 dni; Waiting guide — przewodnik milczy 1 dzień; Offer presented — klient milczy 3 dni; Awaiting payment — klient milczy 2 dni.
- Założenia zatwierdzone razem z obrazem: gdy nic nie przekracza progu, sekcji nie ma; zamknięte fazy (Paid, Completed, Lost, Cancelled) nie mają liczników ani przypomnień; bez żadnej wiadomości licznik liczy od daty utworzenia zapytania; przypomnienia tylko w panelu, bez e-maila; wiadomości automatyczne nie przerywają ciszy.
- Nie w tym zadaniu: automatyczne follow-upy, powiadomienia na telefon, e-maile z przypomnieniem.

## Zakres
- [ ] Licznik ciszy liczony z ostatniej wiadomości każdej strony (bez nowych kolumn, jeśli da się z `messages`).
- [ ] Progi przypomnień per faza w konfiguracji `@fa/core` (wartości do zatwierdzenia przez tj w PR).
- [ ] Cron dzienny: Odłożone z datą ≤ dziś wracają do fazy sprzed odłożenia przez `transition()`.

## Gotowe, gdy
- [ ] Test: Odłożone z datą dzisiejszą → po cronie w fazie sprzed odłożenia, zdarzenie systemowe.
- [ ] Red proof: drugi przebieg crona tego samego dnia nic nie zmienia.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Automatyczne wysyłanie follow-upów (tylko przypomnienia dla ludzi). Powiadomienia na telefon.

## Bramki STOP
- Brak zatwierdzonego przez tj obrazu ekranu → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-21 · dni ciszy to dni kalendarzowe w Europe/Warsaw (dzień naszej wiadomości → dziś) · ten sam zegar co data powrotu i „yesterday” na liście · odrzucone: pełne doby po 24 h (licznik zmieniałby się w środku dnia).
- 2026-12-21 · „wróciło dziś” czytane z dziennika zdarzeń (`status.changed` z `postponed`, `source = cron`, dziś w Warszawie) · bez nowej kolumny, zgodnie z zakresem · odrzucone: kolumna `returned_at` (migracja).
- 2026-12-21 · sekcja to nowa wartość `section = 'today'` w `@fa/core` (`list.ts`), progi i licznik w `follow-up.ts` (czyste funkcje, tabela `Record<InquiryStatus, …>`) · lista i karta liczą tak samo · odrzucone: liczenie w komponencie.
- 2026-12-21 · kolejność w sekcji: najpierw „wróciło dziś”, potem New, potem ostatnia aktywność · jak dotychczasowa lista (New pierwsze) · odrzucone: sortowanie po liczbie dni.
- 2026-12-21 · cron `/api/cron/postponed-return` o `0 5 * * *` UTC (06:00 CET / 07:00 CEST), jak `offer-sla` · logika w `@fa/core/inquiries/postponed-return`, trasa tylko sprawdza `CRON_SECRET` i woła · odrzucone: logika w trasie.
- 2026-12-21 · błąd jednego zapytania w cronie nie zatrzymuje reszty; przebieg kończy się 500 z licznikami, żeby Vercel pokazał błąd · odrzucone: przerwanie na pierwszym błędzie.
- 2026-12-21 · Odłożone nie mają liczników (jak zamknięte) · zatwierdzony obraz mówi o licznikach na otwartych wierszach · odrzucone: licznik na Odłożonych.
- 2026-12-21 · `listInquiries()` / `readInquiryCard()` przyjmują `now`; strona listy używa jednego zegara do odczytu i wyświetlenia · odrzucone: dwa `Date.now()`.

## Notatki z realizacji
- 2026-12-17, tj: Odłożone schowane, system przypomina w terminie podanym przez klienta.
- 2026-12-21, tj (odpowiedzi na pytania przed startem):
  - Zapytanie w Waiting guide bez żadnej wiadomości do/od przewodnika w panelu: licznika przewodnika nie ma i nie trafia do sekcji z powodu przewodnika.
  - Wiersz, który kwalifikuje się do „Do odezwania się dziś”, jest tylko w sekcji (znika z głównej listy niżej).
  - Nasza wiadomość dziś bez odpowiedzi: pokazujemy „cisza klienta: 0 dni”.
- 2026-12-21, tj: przyjęte (PR #302) — CI zielone na 21a48dab, red proofs drugiego przebiegu crona i 401 wklejone, podgląd obejrzany bez uwag; Waiting guide bez licznika, gdy w panelu brak wiadomości z przewodnikiem — zostaje tak (6 takich zapytań na prod 21 XII).
