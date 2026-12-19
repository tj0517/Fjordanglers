---
id: FA-A.24
title: Wiadomość — wskazówka, Generate draft, wysyłka mailem albo SMS-em (SMS: USA i Kanada)
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.24-compose-send
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.24 — Wiadomość z panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core`: `messages/send.ts`, `channels/email.ts`, `ai/draft-reply*.ts`, `ai/judge-reply.ts`
- stan bota SMS: Closer odstawiony 18.12 (PR #242/#243 zaparkowane, FA-S.03 skreślone) — kod SMS nie jest w `main`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
tj odpisuje z karty: wpisuje krótką wskazówkę, klika Generate draft, poprawia i wysyła mailem albo SMS-em. Sam nie pisze odpowiedzi od zera.

## Jak to ma wyglądać
Zatwierdzone przez tj 16.12 (zasady wysyłki); obraz:
```
Wskazówka: [ podaj cenę dla 2 os., zapytaj o daty        ]  [Generate draft]
┌ szkic ─────────────────────────────────────────────┐
│ Hi John, …                                         │
└────────────────────────────────────────────────────┘
Wyślij: (•) e-mail  ( ) SMS (tylko USA/Kanada)          [Wyślij]
```
Nocą AI odpisuje nowym klientom samo (bez zmian względem dzisiejszego agenta); w pozostałych przypadkach wysyła tj z panelu.

## Zakres
- [ ] Szkic z wątku + wskazówki (z faktów potwierdzonych, gdy FA-A.19 gotowe).
- [ ] Wysyłka mailem przez istniejący kanał; zapis w `messages`, zdarzenie.
- [ ] SMS: nowy kanał na Twilio, tylko numery +1 (USA/Kanada); inne kraje → opcja niedostępna z wyjaśnieniem.
- [ ] Ochrona przed podwójną wysyłką (przycisk zablokowany do końca żądania, klucz idempotencji).

## Gotowe, gdy
- [ ] Red proof: SMS na numer spoza +1 → odmowa w `@fa/core`, nie tylko w UI.
- [ ] Red proof: dwa szybkie wysłania tego samego szkicu → jedna wiadomość.
- [ ] Test e2e z atrapą kanałów: wysyłka mailem i SMS zapisuje wiadomość i zdarzenie.
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Reguła „powiadomienie → odpowiedź po 5 min” z losowym opóźnieniem → poza planem. Bot SMS (Closer) → przebudowa od zera, osobno.

## Bramki STOP
- Numer Twilio i klucze ustawia tj; agent nie wysyła nic na prawdziwe numery.
- Jeśli numer Twilio nie jest zweryfikowany do wysyłki do USA/Kanady (rejestracja A2P/toll-free) — STOP i raport.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Decyzje techniczne
- 2026-12-19 · Kanał SMS budowany w tym zadaniu, nie przeniesiony z Closera · Closer idzie do przebudowy od zera (tj 18.12).

## Notatki z realizacji
- 2026-12-16, tj: wiadomość do klienta idzie mailem albo SMS-em według jego wyboru; nigdy nie chce pisać odpowiedzi od zera.
