---
id: FA-S.03
title: Closer — włączenie dla nowych zapytań: wyłącznik w env, jeden kanał prowadzący na zapytanie, przekazanie tj przy handoff, pomiar
stage: S
status: todo
difficulty: M
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-s.03-closer-live
depends_on: [FA-S.01, FA-S.02]
blocked_by_questions: [O-SMS-2]
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
---

# FA-S.03 — Closer: włączenie na produkcji

## Pytanie do tj przed startem (O-SMS-2)
Co robi agent mailowy, gdy rusza SMS:
- **A** — mail zostaje jako potwierdzenie z tym samym pytaniem; kanał, na który klient odpisze pierwszy, prowadzi dalej, drugi milknie.
- **B** — przy telefonie w zapytaniu mail milknie od razu, prowadzi SMS.

## Zakres
- [ ] `CLOSER_SMS_ENABLED` (off / shadow / on). `shadow` = bot tworzy szkice i zdarzenia, nic nie wysyła — tydzień porównania z rzeczywistością.
- [ ] Kanał prowadzący zapisany na zapytaniu (zdarzenie przy zmianie); agent mailowy respektuje go.
- [ ] `handoff` → zdarzenie z powodem + powiadomienie tj (kanał do ustalenia: push z aplikacji / WhatsApp / e-mail); po handoff bot milczy.
- [ ] Gdy tj lub Krzychu odpisze ręcznie w wątku → bot milknie (jak dziś agent mailowy).
- [ ] Metryki w adminie: % zapytań, które doszły do oferty, czas do oferty, odpowiedzi klientów per kanał — przed/po.

## Gotowe, gdy
- [ ] Tydzień w `shadow` z raportem: ile szkiców by wyszło, ile złamań reguł zatrzymał filtr, ile handoffów.
- [ ] Włączenie `on` decyzją tj; CI zielone.
