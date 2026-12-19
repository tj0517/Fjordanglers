---
id: FA-A.25
title: Follow-upy — licznik ciszy, przypomnienia, powrót Odłożonych w terminie klienta
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.25-follow-ups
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
**Propozycja do zatwierdzenia przez tj przed startem.** Na liście i karcie: „cisza klienta: 4 dni” / „cisza przewodnika: 2 dni”; na górze listy sekcja „Do odezwania się dziś (3)”. Odłożone w dniu powrotu wracają na górę z dopiskiem „klient prosił o kontakt dziś”.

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

## Notatki z realizacji
- 2026-12-17, tj: Odłożone schowane, system przypomina w terminie podanym przez klienta.
