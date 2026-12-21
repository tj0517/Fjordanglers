---
id: FA-A.24
title: Wiadomość — wskazówka, Generate draft, wysyłka mailem albo SMS-em (SMS: USA i Kanada)
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.24-compose-send
pr: [298, 301]
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: true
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
- [ ] SMS przychodzący: odpowiedź klienta SMS-em trafia do wątku karty (webhook Twilio, podpis, idempotencja po id wiadomości Twilio); nadawca bez dopasowania albo z kilkoma → lista unmatched (tj 21.12).
- [ ] Migracja: `sms` w `messages.channel`, `inquiry_events.channel`, `unmatched_messages.source` (osobny PR, przed kodem).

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
- 2026-12-21 · Panel nie trzyma kluczy AI/Resend/Twilio: akcje panelu (`requireStaff()`) wołają podpisany `/api/inquiry-reply` na stronie, jak oferta FA-A.26 · klucze w jednym projekcie Vercel · odrzucone: klucze także w projekcie panelu.
- 2026-12-21 · Twilio REST przez `fetch`, bez SDK · jedno wywołanie (POST Messages.json) i podpis HMAC-SHA1 w kilkunastu liniach, zero nowej zależności · odrzucone: pakiet `twilio`.
- 2026-12-21 · Reguła +1 = zapisany numer `+1` + 10 cyfr NANP po usunięciu spacji/kresek/nawiasów; sprawdzana w `sendMessage` przed tknięciem szkicu i w adapterze przed wywołaniem dostawcy · odpowiedź tj 21.12 · odrzucone: zgadywanie kraju.
- 2026-12-21 · SMS przychodzący: wiadomość + `message.received` + `last_contact_at` w jednej transakcji przez funkcję `record_inbound_sms` (idempotentna po `external_id`), unmatched raz na id dzięki unikalnemu indeksowi · reguła 5 CLAUDE.md · odrzucone: dwa osobne zapisy jak w webhooku WhatsApp.
- 2026-12-21 · Adres webhooka do podpisu: `TWILIO_SMS_WEBHOOK_URL`, domyślnie `NEXT_PUBLIC_APP_URL` + `/api/webhooks/sms` · podpis Twilio obejmuje dokładny URL, a `req.url` na Vercelu może się różnić · odrzucone: `req.url`.
- 2026-12-21 · Atrapa SMS = `PROVIDERS_DEV_FAKE` (jak Stripe/AI z FA-A.26); „skonfigurowane” = są trzy wartości Twilio, niezależnie od atrapy · produkcja odmawia startu z tą flagą · odrzucone: osobna flaga SMS.
- 2026-12-21 · Nieudana wysyłka u dostawcy: wiersz `failed`, tekst zapisany jako nowy szkic, panel dostaje jego id i można wysłać ponownie · szkic zostaje (obraz ekranu) · odrzucone: wymóg ponownego Generate.
- 2026-12-21 · Szkic należy do kanału, dla którego wygenerowano; po zmianie kanału Send wyłączony z jednym zdaniem „Generate it again…” · odpowiedź tj 21.12 · odrzucone: czyszczenie tekstu.

## Notatki z realizacji
- 2026-12-16, tj: wiadomość do klienta idzie mailem albo SMS-em według jego wyboru; nigdy nie chce pisać odpowiedzi od zera.
- 2026-12-21, tj: nie ma jeszcze konta Twilio — opcja SMS ma być wyłączona z powodem „nie skonfigurowano”, dopóki nie ma kluczy.
- 2026-12-21, tj: odpowiedzi klienta SMS-em trafiają do wątku karty zapytania, jak każda inna wiadomość.
- 2026-12-21, tj: szkic SMS jest krótki (kilka zdań, bez nagłówka i podpisu maila); zmiana kanału po wygenerowaniu wymaga ponownego Generate.
- 2026-12-21, tj: SMS od numeru bez zapytania albo z kilkoma zapytaniami → lista „unmatched messages” w starym panelu (jak WhatsApp i e-mail).
- 2026-12-21, tj: na pytanie, które numery dostają SMS (78 zapisanych z +1, 27 jako „1 + 10 cyfr” bez +, 26 dziesięciocyfrowych bez kierunkowego): „add the deferred task to polite phone input” — SMS tylko dla numerów zapisanych z +1; poprawa pola telefonu w formularzu jako zadanie odłożone (docs/deferred-tasks.md).
- 2026-12-21, tj: odbiór — #298 (migracja SMS) na produkcji, run 50798171582 na 151c6ec7, odczyt prod wklejony w #301; #301: kompozytor obejrzany na podglądzie i przyjęty, red proofs (+1 w @fa/core, jedna wysyłka szkicu, podpis i idempotencja webhooka) i e2e z atrapami udowodnione. Twilio (konto, klucze, webhook) i .env.example po stronie tj.
