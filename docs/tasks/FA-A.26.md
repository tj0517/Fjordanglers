---
id: FA-A.26
title: Szkic oferty z rozmowy, Create Link, zapis danych oferty pod statystyki
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.26-offer-draft-link
depends_on: [FA-A.23, FA-A.10]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.26 — Szkic oferty i Create Link

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/adr/0004-money-in-cents-frozen-fx.md`; `@fa/core` po FA-A.06: `ai/draft-deposit-link.ts`, `inquiries/deposit*.ts`, Stripe
- FA-A.10 — cennik i funkcja ceny (−10% / +20%)
- kolumny ofert w `inquiries` (`offer_*`, `deposit_*`, `internal_deal_total_eur`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Z rozmowy powstaje szkic oferty z ceną z cennika przewodnika; tj sprawdza i jednym kliknięciem tworzy link do zaliczki. Dane oferty (lokalizacja, przewodnik, liczba osób, wartość wyjazdu, zaliczka) zapisują się pod statystyki.

## Jak to ma wyglądać
**Propozycja do zatwierdzenia przez tj przed startem.**
```
Szkic oferty                            z rozmowy + cennik Josha
Przewodnik: Josh Hart · Full day · 2 os. · 10.02
Cena klienta: 1 320 NZD   Zaliczka FA: 330 NZD   Reszta do przewodnika: 990 NZD
[Popraw]                                 [Create Link]
```

## Zakres
- [ ] Szkic: AI wyciąga z wątku przewodnika, pozycję cennika, liczbę osób, datę; cena z funkcji ceny, nie z modelu.
- [ ] Brak ceny w potwierdzonym cenniku → szkic bez ceny i wyraźny komunikat (agent nie zgaduje).
- [ ] Create Link przez istniejącą ścieżkę zaliczki; faza → Awaiting payment przez `transition()`.
- [ ] Zapis danych oferty w centach z walutą i zamrożonym kursem.

## Gotowe, gdy
- [ ] Red proof: pozycja cennika niepotwierdzona → brak ceny w szkicu.
- [ ] Test: cena klienta i zaliczka równe wynikowi funkcji z FA-A.10 (przykład Josha).
- [ ] Red proof: podwójne kliknięcie Create Link → jeden link.
- [ ] Typecheck/lint/test/build zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- Stripe Connect (wstrzymane). Wysyłka oferty jako PDF.

## Bramki STOP
- Brak zatwierdzonego przez tj obrazu ekranu → nie startuj.
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod decyduje tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-17, tj: każda cena w cenniku to kwota, od której odliczamy 10% i do której doliczamy 20%.
