---
id: FA-7.23
title: Newsletter z formularza zapytania — zapis od razu po zaznaczeniu checkboxa, bez maila z potwierdzeniem
stage: 7
status: review
difficulty: S
model: opus
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-7.23-form-newsletter-no-confirm
pr: 334
depends_on: [FA-7.21, FA-7.22]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 2
owner: tj
---

# FA-7.23 — Newsletter z formularza zapytania bez drugiego potwierdzenia

## Kontekst — przeczytaj przed startem
- `docs/tasks/FA-7.21.md` — checkbox w trzech formularzach; to zadanie zmienia jego punkt o mailu potwierdzającym
- `docs/tasks/FA-7.22.md` — odbiorcy newslettera i zasada „ostatnie kliknięcie wygrywa”
- `packages/db/src/newsletter.ts`, `apps/web/src/lib/inquiry-newsletter.ts`, `apps/web/src/lib/newsletter/consent.ts`

## Cel
Kto zaznaczy checkbox newslettera w formularzu zapytania, jest na liście od razu po wysłaniu. Nie dostaje osobnego maila z prośbą o potwierdzenie, który odciągał od zapytania. Na `/2027` potwierdzenie mailem zostaje, bo tam każdy może wpisać dowolny adres.

## Zakres
- [x] Zaznaczony checkbox zapisuje wiersz `news` z `confirmed_at`, treścią zgody, datą i stroną; bez maila.
- [x] Adres trafia do segmentu w Resend tak samo jak po kliknięciu w link (`recordConsent`).
- [x] Adres czekający na potwierdzenie z `/2027` zostaje potwierdzony checkboxem, a stary link pokazuje „jesteś na liście”.
- [x] Adres już potwierdzony: wiersz bez zmian. Wypisany, który zaznaczy checkbox ponownie: wraca na listę, jak po ponownym potwierdzeniu.
- [x] Bez zmian: checkbox odznaczony na starcie, limity prób, pominięcie zapytań podejrzanych, brak wpływu na odpowiedź 201.
- [x] Z ekranu podziękowania trzech formularzy znika zdanie o mailu z potwierdzeniem.
- [x] Polityka prywatności: osobno opisany zapis z formularza i z `/2027`.
- [x] Opis listy odbiorców w panelu.

## Gotowe, gdy
- [ ] Testy na lokalnej bazie (`newsletter.test.ts`, `route-newsletter.test.ts`) zielone — biegną w CI `db`.
- [x] Testy trzech formularzy zielone.
- [ ] tj przeczytał nowe zdania w polityce prywatności.

## Poza zakresem
- Zapisy z formularzy sprzed wdrożenia, które nie kliknęły linku: zostają niepotwierdzone, bo obiecaliśmy im mail z potwierdzeniem.
- COMMENT tabeli `newsletter_signups` nadal mówi tylko o linku z maila; zmiana wymaga migracji.

## Notatki z realizacji
- **2026-12-24, tj:** „tak” na pytanie „Usuwamy potwierdzenie z formularza zapytania?”; `/2027` zostaje z potwierdzeniem.

## Decyzje techniczne
- (2026-12-24) Ponowne zaznaczenie po wypisaniu się przywraca na listę bez maila · to nowa, wyraźna zgoda i ta sama zasada co w FA-7.22 · odrzucone: mail potwierdzający tylko dla wypisanych, bo to drugi tor dla rzadkiego przypadku.
