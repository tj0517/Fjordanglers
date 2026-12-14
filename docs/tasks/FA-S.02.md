---
id: FA-S.02
title: Closer — kanał SMS przez Twilio (numer toll-free USA), tylko pierwsza godzina w nocy; odbiór, STOP, wyzwalacz nocny, panel wątków, wyłączniki
stage: S
status: todo
difficulty: M
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.02-closer-sms-channel
depends_on: [FA-S.01]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-S.02 — Closer: kanał SMS (Twilio)

> **Zakres zmieniony przez tj 2026-12-14** (zastępuje poprzednią wersję tego pliku; O-SMS-1 i O-SMS-2
> rozstrzygnięte niżej). Zachowania bota (prompt, reguły) w tym zadaniu nie stroimy — tj ustawi je później.

## Decyzje tj (2026-12-14)
- **O-SMS-1 → numer firmowy u dostawcy: Twilio, numer toll-free USA.** tj składa weryfikację
  toll-free. Do jej zatwierdzenia nic nie idzie do prawdziwych klientów, a agent e-mailowy działa jak dziś.
- **Tylko numery USA/Kanady idą SMS-em.** Każdy inny kraj zostaje na e-mailu.
- **Bot obsługuje tylko pierwszą godzinę w nocy.** Nowe zapytanie z numerem US/CA, w oknie nocnym
  (22:00–08:00 Europe/Warsaw, konfigurowalne), bez odpowiedzi człowieka po 15 min (konfigurowalne)
  → pierwsza tura bota. Bot odpowiada w wątku przez godzinę od swojego pierwszego SMS-a (konfigurowalne),
  potem milknie i wątek czeka na tj.
- **Bez przypomnień** — ta ścieżka znika z kodu.
- **Bot milknie, gdy tj przejmie wątek** (przycisk „Take over” w panelu albo ręczna odpowiedź w wątku).
- **O-SMS-2 → agent e-mailowy zostaje.** Nowa flaga wyłącza jego nocne odpowiedzi; domyślnie włączone,
  nie przełączać bez tj.

## Zakres
- [x] Odczyt stanu: `messages.channel`, `inquiry_events.channel`, `unmatched_messages.source`,
      `messages.drafted_by` (ograniczenia CHECK) — raport z zapytaniem.
- [x] `src/lib/channels/sms.ts`: wysyłka przez API Twilio (fetch, bez SDK). Dane dostępowe tylko
      w `.env.local` / env Vercela, nigdy w logach. Odmowa dla numerów spoza US/CA.
- [x] Webhook `POST /api/webhooks/twilio-sms` z weryfikacją podpisu `X-Twilio-Signature`
      (red proof: zły podpis → 403, nic nie zapisane).
- [x] Dopasowanie przychodzącego SMS-a do najnowszego otwartego zapytania po numerze; nieznany numer
      → `unmatched_messages` (`source = 'sms'`).
- [x] STOP/UNSUBSCRIBE (i pozostałe słowa Twilio) → numer wyciszony na zawsze (`sms_opt_outs`);
      START nie przywraca. Red proof.
- [x] Wyzwalacz nocny: cron co 5 min; okno, opóźnienie i godzina bota z env.
- [x] Migracja: kanał `sms`, `drafted_by = 'closer'`, tabela `sms_opt_outs`, funkcje zapisujące
      wiadomość i zdarzenia w jednej transakcji; zdarzenia `closer.sms_sent`, `closer.sms_received`,
      `closer.sms_opted_out`, `closer.human_took_over`. Prod tylko przez `deploy-db.yml` po zgodzie tj.
- [ ] Formularz: zgoda SMS pod polem telefonu + link do polityki prywatności — **osobny mały PR**
      (potrzebny do weryfikacji toll-free).
- [x] Panel: lista wątków Closera (otwarty / przekazany / przejęty), transkrypt, „Take over”,
      zatrzymanie bota w wątku.
- [x] `CLOSER_SMS_ENABLED` zostaje `off`. Flaga nocnych odpowiedzi agenta e-mailowego — domyślnie bez zmian.
- [x] (tj 2026-12-14, przed go-live) Bez podwójnych wysyłek: dzierżawa tury per zapytanie
      (`closer_turn_leases`, `claim_closer_turn` / `release_closer_turn`); przychodzący SMS czeka
      `CLOSER_SETTLE_SECONDS` (8 s) i ustępuje nowszemu. Red proof: dwa równoległe sweepy → 1 SMS;
      dwa SMS-y 2 s od siebie → 1 odpowiedź.
- [x] (tj 2026-12-14) Gdy bot nie odpowie na SMS klienta (koniec godziny bota, przekazany, przejęty,
      zatrzymany, wyłączony, nieudana wysyłka) → od razu e-mail do tj (Resend, `OWNER_EMAIL`): imię
      i nazwisko, wiadomość, link do /admin/closer. Red proof.
- [x] (tj 2026-12-14) Harmonogram: plan Vercel = Pro (commit 8dc83ffb „tj: Vercel Pro confirmed”,
      cron co 3 h działa na produkcji) → zostaje cron Vercela `*/5 * * * *`, bez pg_cron.

## Gotowe, gdy
- [ ] Testy z danymi testowymi Twilio i kanałem konsolowym; red proofy: zły podpis, nieznany numer,
      STOP, numer spoza US/CA, okno nocne, przejęcie przez tj.
- [x] Migracja przechodzi lokalnie i w CI (`db`).
- [ ] CI zielone.

## Bramki STOP
- Migracja na prod tylko przez `deploy-db.yml`, po zgodzie tj.
- **Żaden prawdziwy SMS**, dopóki tj nie potwierdzi, że numer toll-free jest zweryfikowany.
  Pierwszy prawdziwy SMS idzie na telefon tj jako klienta testowego.
