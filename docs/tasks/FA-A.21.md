---
id: FA-A.21
title: AI ustawia fazę i pisze podsumowanie przy każdej zmianie, z zapisem pod lejek
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.21-ai-phase-summary
depends_on: [FA-A.20, FA-A.06]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 7
owner: tj
---

# FA-A.21 — AI ustawia fazę i pisze podsumowanie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core` po FA-A.06: `ai/*` (`inquiry-agent`, `extract-trip`, `brief`), `inquiries/brief*.ts`
- FA-A.20 — fazy i `transition()`
- `docs/REBUILD_PLAN.md` §7 — katalog metryk (co lejek musi umieć policzyć)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
tj nie klika statusów. Po każdej nowej wiadomości AI czyta wątek, ustawia fazę przez `transition()` i aktualizuje jedno podsumowanie zapytania. To samo AI zapisuje dane, z których FA-A.28 policzy lejek.

## Jak to ma wyglądać
Bez ekranu. W karcie (FA-A.23) widać podsumowanie i zdarzenie „AI zmieniło fazę: Zbieranie → Waiting guide (powód: …)”.

## Zakres
- [ ] Po każdej przychodzącej i wychodzącej wiadomości: wywołanie Claude z wątkiem → propozycja fazy z uzasadnieniem i nowe podsumowanie (ustrukturyzowane wyjście).
- [ ] Zmiana fazy wyłącznie przez `transition()`; AI nie ustawia Paid (tylko webhook Stripe) ani Completed (data wyjazdu).
- [ ] Ręczna poprawka fazy (FA-A.23) ma pierwszeństwo: AI nie cofa ręcznej zmiany bez nowej wiadomości.
- [ ] Zapis pod lejek: dla każdej zmiany fazy zdarzenie z danymi potrzebnymi w FA-A.28 (lokalizacja, liczba osób, długość wyjazdu, wartość, jeśli znana).

## Gotowe, gdy
- [ ] Red proof: AI zwraca Paid → odrzucone, brak zmiany.
- [ ] Test z atrapą modelu: wiadomość przewodnika z ceną → Offer presented nie jest ustawiane bez wysłania oferty klientowi.
- [ ] Test: po ręcznej poprawce kolejny przebieg AI bez nowej wiadomości nic nie zmienia.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Wysyłanie wiadomości. Ekran. Numbers.

## Bramki STOP
- Włączenie na prod (flaga) decyduje tj po przeglądzie 20 losowych zapytań z lokalnej kopii.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: AI robi całą pracę w tle (statusy, szkice); dane do lejka zapisuje AI.
