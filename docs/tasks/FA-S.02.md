---
id: FA-S.02
title: Closer — wysyłka od dziś: kanał SMS (adapter, odbiór, zapis do `messages`), podpięcie pod nowe zapytania, wyłącznik, przekazanie tj; numer firmowy albo telefon tj
stage: S
status: todo
difficulty: M
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.02-closer-sms-channel
depends_on: [FA-S.01]
blocked_by_questions: [O-SMS-1, O-SMS-2]
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-S.02 — Closer: wysyłka od dziś

**Termin: dziś (13.12.2026), zaraz po akceptacji raportu z FA-S.01.**

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`
- `docs/tasks/FA-S.01.md` — rdzeń, z którym ten kanał się łączy
- `src/lib/channels/types.ts`, `src/lib/channels/whatsapp.ts`, `src/lib/channels/email.ts` — wzór adaptera i zapisu wiadomości

## Pytanie do tj przed startem (O-SMS-1)
Skąd wychodzą SMS-y:
- **A — numer firmowy u dostawcy SMS** (Twilio lub podobny). Uwaga na dziś: wysyłka do numerów USA (ok. 60% klientów) wymaga weryfikacji firmy u operatora (kilka dni roboczych) — do tego czasu z numeru firmowego dziś pójdą tylko numery spoza USA/Kanady.
- **B — telefon tj** przez most z Maca (iMessage/SMS). Działa dziś do wszystkich krajów; tylko gdy Mac jest włączony.
- Można zacząć od B dziś i przełączyć na A po weryfikacji — adapter jest ten sam.
Adapter ma być ten sam w obu wariantach (`ChannelAdapter`); różni się tylko implementacja `send`/`parseInbound`.

## Zakres
- [ ] Odczyt stanu: `messages.channel` (typ, ograniczenia) i jak dziś zapisują się wiadomości WhatsApp — raport.
- [ ] Adapter `src/lib/channels/sms.ts` zgodny z `ChannelAdapter`; numer klienta w E.164.
- [ ] Webhook przychodzących z weryfikacją podpisu dostawcy (red proof: zły podpis → 401, nic nie zapisane).
- [ ] Każda wiadomość (wychodząca i przychodząca) w `messages` z `channel = 'sms'`, `drafted_by = 'closer'` dla bota, zdarzenia `message.sent` / `message.received` w `inquiry_events`.
- [ ] Dopasowanie przychodzącego SMS-a do zapytania po numerze telefonu (najnowsze otwarte zapytanie); nieznany numer → `unmatched_messages`.
- [ ] STOP/UNSUBSCRIBE → numer wyciszony na stałe (wymóg operatorów), test.
- [ ] Podpięcie: nowe zapytanie z telefonem → pierwszy SMS bota w ciągu minut; `CLOSER_SMS_ENABLED=on|off` jako wyłącznik awaryjny.
- [ ] `handoff` → zdarzenie z powodem + powiadomienie tj; po handoff bot milczy. Gdy tj lub Krzychu odpisze ręcznie w wątku → bot milknie.
- [ ] O-SMS-2 (decyzja tj przed startem): czy mail agenta zostaje jako potwierdzenie (kanał, na który klient odpisze pierwszy, prowadzi dalej), czy milknie, gdy jest telefon.

## Gotowe, gdy
- [ ] Wysyłka i odbiór na telefon tj jako klienta testowego — zrzut + rekordy `messages` z zapytania SQL wklejone.
- [ ] Red proofy: zły podpis, nieznany numer, STOP.
- [ ] CI zielone.

## Bramki STOP
Migracja tylko przez `deploy-db.yml` (zatwierdza tj). Pierwszy SMS do prawdziwego klienta dopiero po teście na telefonie tj (tj dostaje pierwszego SMS-a jako „klient”).
