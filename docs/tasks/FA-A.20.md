---
id: FA-A.20
title: Nowe fazy zapytań w silniku (New, Zbieranie informacji, Waiting guide, Offer presented, Awaiting payment, Paid, Completed, Lost, Cancelled, Odłożone)
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.20-inquiry-phases
depends_on: [FA-A.05]
blocked_by_questions: [O-66]
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.20 — Nowe fazy zapytań

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core` po FA-A.05: `inquiries/state.ts` (`STATUSES`, tabela przejść, `transition()`), `inquiries/history.ts`, `events/*`
- ograniczenie `inquiries_status_check` i wszystkie miejsca w kodzie i widokach SQL czytające `inquiries.status` (stary panel, metryki, cron `offer-sla`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Fazy zapytań w silniku mówią to, co tj chce widzieć: czy klient w ogóle odpisał, czy zbieramy informacje, czy czekamy na przewodnika. Odłożone zapytania znikają z widoku i wracają w dniu, który podał klient.

## Jak to ma wyglądać
Ustalone przez tj 17.12:
| Faza | Znaczenie |
|---|---|
| New | klient jeszcze nie odpisał (nawet jeśli FA już napisało) |
| Zbieranie informacji | klient odpisał, zbieramy dane (zastępuje `qualifying`) |
| Waiting guide | czekamy na przewodnika |
| Offer presented | klient ma ofertę |
| Awaiting payment | link wysłany |
| Paid | zaliczka zapłacona |
| Completed | wyjazd się odbył |
| Lost, Cancelled | koniec |
| Odłożone | klient wróci w podanym terminie; ukryte, przypomnienie w dniu terminu |

`handed_over` przestaje być fazą: zostaje powiadomienie i ptaszek „przekazane”, który zaznacza admin. Własna odpowiedź FA nie jest fazą, tylko zdarzeniem.

**Przejścia (O-66, propozycja do zatwierdzenia):** środek procesu jak dziś (Zbieranie ↔ Waiting guide ↔ Offer presented), New → Zbieranie automatycznie przy pierwszej wiadomości klienta, Odłożone z każdej fazy otwartej i z powrotem do fazy sprzed odłożenia, Lost → powrót jak dziś.

## Zakres
- [ ] Odczyt stanu: liczba zapytań per status na prod (SELECT, wkleja tj), lista miejsc czytających `status`.
- [ ] Migracja: nowe wartości, ptaszek przekazania z osobą i czasem, data powrotu Odłożonych; mapowanie istniejących wierszy (`qualifying` → Zbieranie, `handed_over` → Paid + ptaszek) z liczbami przed i po.
- [ ] `transition()` z nową tabelą przejść; zdarzenia jak dziś.
- [ ] New → Zbieranie przy pierwszej przychodzącej wiadomości klienta (w silniku, nie w UI).
- [ ] Stary panel i metryki dalej działają (etykiety, filtry, widoki SQL zaktualizowane).

## Gotowe, gdy
- [ ] Red proof: przejście spoza tabeli → błąd, brak zapisu i brak zdarzenia.
- [ ] Test: wiadomość klienta w fazie New → Zbieranie, zdarzenie z `actor_kind` systemowym.
- [ ] Test: Odłożone → powrót do fazy sprzed odłożenia.
- [ ] Liczby per status przed i po migracji na lokalnej kopii zgodne z mapowaniem (wklejone).
- [ ] Typecheck/lint/test/build zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- AI ustawiające fazę → FA-A.21. Przypomnienia Odłożonych → FA-A.25. Lista → FA-A.22.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod decyduje tj.
- Bez odpowiedzi tj na O-66 → nie startuj.
- Migracja danych na prod: liczby przed/po do akceptacji tj przed `db push`.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-17, tj: lista faz jak w tabeli; handed over to powiadomienie + ptaszek; Odłożone schowane, przypomnienie w dniu podanym przez klienta.
