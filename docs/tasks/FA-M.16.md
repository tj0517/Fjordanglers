---
id: FA-M.16
title: ADR-0006 — przedpłata przewodnika przez Stripe Connect, FA jako agent przewodnika; aktualizacja CLAUDE.md i ADR-0001
stage: M
status: done
difficulty: S
model: sonnet
model_approved:
effort: medium
agent: fa-architect
branch: docs/fa-m.16-adr-0006-connect-guide-prepayment
pr: 238
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 1
owner: tj
---

# FA-M.16 — ADR-0006: przedpłata przewodnika przez Connect

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — dziś mówi „not Stripe Connect” i „FA never holds money that is not its own”
- `docs/adr/0001-agency-model-not-marketplace.md` — decyzja, którą ten ADR częściowo zastępuje
- `docs/adr/README.md`, `docs/adr/0004-money-in-cents-frozen-fx.md` — format ADR i reguła kursu
- `docs/04-open-questions.md` — O-35 (polityka zwrotu), O-60, O-61, O-62

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Model płatności się zmienia: klient płaci jednym linkiem depozyt = opłata FA + przedpłata przewodnika
(np. 700 = 200 + 500), a część przewodnika trafia na jego konto Stripe Connect. FA nadal jest agencją
i działa **w imieniu i na rzecz przewodnika** — nie kupuje i nie odsprzedaje usługi. Dopóki `CLAUDE.md`
i ADR-0001 mówią „bez Connecta”, każdy agent przy FA-M.17–M.22 trafi na sprzeczność. To zadanie
zapisuje nową decyzję i usuwa sprzeczność, zanim powstanie kod.

## Zakres
- [ ] Odczyt bieżącego stanu: `CLAUDE.md` (sekcje „What FjordAnglers is”, „Stack”), ADR-0001, `docs/adr/README.md`.
- [ ] Nowy `docs/adr/0006-guide-prepayment-via-connect.md` (status accepted 2026-12-09, tj), treść wyłącznie z decyzji poniżej:
  - opłata FA zostaje przychodem FA; przedpłata przewodnika to pieniądze przewodnika, pobierane przez FA jako agenta
    na podstawie umowy agencyjnej z przewodnikiem; środki leżą na rachunku Stripe (licencjonowana instytucja
    pieniądza elektronicznego), FA ich nie trzyma na własnym rachunku bankowym;
  - mechanizm: zwykły Payment Link na koncie FA + przelew (Stripe transfer) do konta Connect przewodnika robiony
    przez webhook po płatności (O-60: przewodnik pokrywa dokładną prowizję Stripe od całej kwoty, odejmowaną od jego części);
  - przewodnik dostaje przelew od razu po płatności i wypłaca go do banku według standardowego harmonogramu (O-61);
    **ryzyko przyjęte przez tj 2026-12-09:** gdy przewodnik odwoła po wypłacie, zwrot dla klienta obciąża saldo FA,
    a FA zostaje z roszczeniem do przewodnika;
  - kwota przedpłaty wpisywana ręcznie przy linku (O-62);
  - kraje: przelewy z platformy w PL tylko do kont w EOG, UK, CH, US, CA (Stripe cross-border payouts); Chile, Argentyna
    i inne poza tą listą zostają na starym modelu (sam depozyt FA, reszta płatna przewodnikowi na miejscu);
  - przewodnik bez aktywnego konta wypłat = zwykły link jak dziś.
- [ ] ADR-0001: status „partially superseded by ADR-0006 (2026-12-09)” + jedno zdanie, co dalej obowiązuje (model agencyjny, brak marketplace, brak silnika anulacji).
- [ ] `CLAUDE.md`: „What FjordAnglers is” i „Stack” opisują nowy przepływ jednym–dwoma zdaniami z odsyłaczem do ADR-0006; zdanie „not Stripe Connect” zastąpione „Connect only for transferring the guide's prepayment (ADR-0006); not a marketplace”.
- [ ] `docs/adr/README.md`: wiersz ADR-0006.

## Gotowe, gdy
- [ ] ADR-0006 istnieje i zawiera wszystkie sześć punktów z Zakresu — `cat docs/adr/0006-*.md` wklejony w raport.
- [ ] `grep -n "not Stripe Connect\|never holds money" CLAUDE.md` → żadne zdanie nie przeczy ADR-0006 (wynik wklejony).
- [ ] ADR-0001 ma status „partially superseded” — `head -5 docs/adr/0001-*.md`.
- [ ] Żadnych zmian poza `docs/` i `CLAUDE.md` — `git diff --stat main...HEAD`.

## Poza zakresem
- Kod, migracje, ustawienia Stripe → FA-M.17–M.21.
- Treść aneksu do umowy z przewodnikiem i ToS → FA-M.22.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
brak

## Weryfikacja
```
cat docs/adr/0006-*.md
grep -n "Connect\|never holds money" CLAUDE.md docs/adr/0001-*.md
git diff --stat main...HEAD
```

## Notatki z realizacji
- **2026-12-09, tj (/wf-plan):** wariant A (link na koncie FA, część przewodnika przelewana na jego konto Connect),
  O-60 dokładna prowizja po płatności, O-61 przelew i wypłata od razu, O-62 kwota ręcznie, pełna wersja ze zwrotami (FA-M.21).
- **2026-12-09, tj:** zdanie „FA never holds money that is not its own” przepisane wg ADR-0006 (brzmienie w prompcie).
- **2026-12-09, tj:** `docs/adr/README.md` — wariant A: tabela indeksu wszystkich ADR, kolumny tylko Number · Title · Status · File; Status kopiowany dosłownie z linii statusu w pliku ADR, żeby tabela nie mogła przeczyć plikom.
- **2026-12-09, tj:** do reguł w `docs/adr/README.md` dopisane zdanie: „The status line is the one part of an accepted ADR that changes — when a later ADR supersedes it.”
- **2026-12-09, tj:** przyjęte po review (wf-review w app) — kryteria 1–4 sprawdzone odczytem gałęzi, CI zielone na c7f5f2d.
