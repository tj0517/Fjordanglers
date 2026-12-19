---
id: FA-A.29
title: Opieka po zaliczce — potwierdzenie zaopiekowania, przypomnienia przed i po wyjeździe
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.29-post-deposit-care
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.29 — Opieka po zaliczce

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- FA-A.20 (Paid, Completed, ptaszek przekazania), FA-A.25 (mechanizm przypomnień)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Żaden opłacony wyjazd nie zostaje bez opieki: admin potwierdza, że deal jest zaopiekowany, a system przypomina o kontakcie ok. 30 dni przed wyjazdem (logistyka, sprzęt), tydzień przed (potwierdzenie) i po wyjeździe (opinia, zgoda na zdjęcia). Po dacie wyjazdu faza przechodzi na Completed sama. Dział należy do Krzycha.

## Jak to ma wyglądać
**Obraz ekranu do zatwierdzenia przez tj przed startem.** Propozycja: podstrona „Opieka” z opłaconymi wyjazdami po dacie, z ptaszkami „zaopiekowane”, „30 dni”, „7 dni”, „po wyjeździe” i sekcją „Na dziś”.

## Zakres
- [ ] Pola/zdarzenia dla czterech punktów kontaktu z osobą i czasem.
- [ ] Przypomnienia na dziś liczone z daty wyjazdu.
- [ ] Cron: Paid z datą wyjazdu w przeszłości → Completed przez `transition()`.
- [ ] Dostęp `requireStaff()`.

## Gotowe, gdy
- [ ] Test: wyjazd za 30 dni pojawia się w „Na dziś”; po zaznaczeniu znika, zdarzenie z osobą.
- [ ] Red proof: cron nie zmienia zapytań bez daty wyjazdu.
- [ ] Typecheck/lint/test/build zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- Automatyczne wiadomości do klienta. Paczka powitalna.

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
- 2026-11-24, tj: dwa kontakty przed wyjazdem (~30 dni i tydzień), opinia i zgoda na zdjęcia, automatyczne Completed po dacie.
- 2026-12-16, tj: zamiast liczb — przypomnienia i potwierdzenie, że deal jest zaopiekowany.
