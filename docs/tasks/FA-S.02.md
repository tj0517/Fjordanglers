---
id: FA-S.02
title: Closer — kanał SMS: adapter wg `ChannelAdapter`, webhook przychodzących, zapis do `messages` (channel = 'sms'); numer firmowy albo telefon tj
stage: S
status: todo
difficulty: M
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.02-closer-sms-channel
depends_on: [FA-S.01]
blocked_by_questions: [O-SMS-1]
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-S.02 — Closer: kanał SMS

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`
- `docs/tasks/FA-S.01.md` — rdzeń, z którym ten kanał się łączy
- `src/lib/channels/types.ts`, `src/lib/channels/whatsapp.ts`, `src/lib/channels/email.ts` — wzór adaptera i zapisu wiadomości

## Pytanie do tj przed startem (O-SMS-1)
Skąd wychodzą SMS-y:
- **A — numer firmowy u dostawcy SMS** (Twilio lub podobny; numer USA, bo ok. 60% telefonów klientów to +1). Wymaga weryfikacji firmy u operatora przed wysyłką do USA (kilka dni roboczych) — tj zakłada konto i składa wniosek; kod może powstać wcześniej na koncie testowym.
- **B — telefon tj** przez most z Maca (iMessage/SMS). Szybciej, ale działa tylko, gdy Mac jest włączony, i miesza prywatną skrzynkę z firmową.
Adapter ma być ten sam w obu wariantach (`ChannelAdapter`); różni się tylko implementacja `send`/`parseInbound`.

## Zakres
- [ ] Odczyt stanu: `messages.channel` (typ, ograniczenia) i jak dziś zapisują się wiadomości WhatsApp — raport.
- [ ] Adapter `src/lib/channels/sms.ts` zgodny z `ChannelAdapter`; numer klienta w E.164.
- [ ] Webhook przychodzących z weryfikacją podpisu dostawcy (red proof: zły podpis → 401, nic nie zapisane).
- [ ] Każda wiadomość (wychodząca i przychodząca) w `messages` z `channel = 'sms'`, `drafted_by = 'closer'` dla bota, zdarzenia `message.sent` / `message.received` w `inquiry_events`.
- [ ] Dopasowanie przychodzącego SMS-a do zapytania po numerze telefonu (najnowsze otwarte zapytanie); nieznany numer → `unmatched_messages`.
- [ ] STOP/UNSUBSCRIBE → numer wyciszony na stałe (wymóg operatorów), test.

## Gotowe, gdy
- [ ] Wysyłka i odbiór na koncie testowym dostawcy (lub na moście w wariancie B) — zrzut + rekordy `messages` z zapytania SQL wklejone.
- [ ] Red proofy: zły podpis, nieznany numer, STOP.
- [ ] CI zielone.

## Poza zakresem
Podpięcie bota pod nowe zapytania i wyłącznik → FA-S.03.

## Bramki STOP
Migracja tylko przez `deploy-db.yml` (zatwierdza tj). Żadnej wysyłki do prawdziwych klientów w tym zadaniu.
