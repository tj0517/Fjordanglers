---
id: FA-M.17
title: Ustawienia Stripe Connect (robi tj) — profil platformy, kraje, branding, zdarzenia kont, test na koncie z Islandii
stage: M
status: dropped
difficulty: S
model: —
model_approved:
effort:
agent: — (człowiek)
branch: —
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 1
owner: tj
---

# FA-M.17 — Ustawienia Stripe Connect (człowiek)

## Kontekst — przeczytaj przed startem
- `docs/adr/0006-guide-prepayment-via-connect.md` (po FA-M.16)
- Stripe: https://docs.stripe.com/connect/connect-cross-border-payouts, https://docs.stripe.com/connect/accounts-v2
- `src/app/api/stripe/webhook/route.ts` — trasa trzymana dla żywego endpointu `brilliant-glow` (zdarzenia kont połączonych)

## Cel
Konto Stripe FA ma włączony Connect jako platforma, która przelewa przedpłatę przewodnikom z EOG, UK, CH, US, CA,
a w trybie testowym potwierdzono, że przelew do konta z Islandii przechodzi. Bez tego FA-M.18 nie ma czego wywołać.

## Zakres
- [ ] Odczyt bieżącego stanu: Dashboard → Connect (czy profil platformy istnieje), Workbench → Event destinations (`brilliant-glow`: URL, zdarzenia).
- [ ] Profil platformy Connect: model „marketplace / platform pays out service providers”, FA ponosi prowizje Stripe i odpowiada za ujemne salda (jedyna konfiguracja dla przelewów z platformy).
- [ ] Kraje onboardingu: EOG (w tym Islandia, Norwegia), UK, CH, US, CA.
- [ ] Branding onboardingu (nazwa, logo, kolor `#0A2E4D`).
- [ ] Tryb testowy: utworzone konto testowe z krajem IS, onboarding testowy przejdzie, przelew testowy 1 EUR z platformy dochodzi (`Transfer` ze statusem paid w panelu konta).
- [ ] Event destination dla zdarzeń kont połączonych: `brilliant-glow` (live) dostaje zdarzenia aktualizacji konta, których użyje FA-M.18 (lista do potwierdzenia z agentem FA-M.18 — on czyta dokumentację), ten sam endpoint testowy dla trybu test.
- [ ] Sekrety: `STRIPE_CONNECT_WEBHOOK_SECRET` (live i test) w Vercel — tj, nie agent.

## Gotowe, gdy
- [ ] Zrzut / opis: profil platformy zapisany, lista krajów — w notatkach poniżej.
- [ ] Testowy przelew do konta IS: id transferu i status w notatkach.
- [ ] `brilliant-glow` ma zdarzenia kont — lista w notatkach.

## Poza zakresem
- Kod → FA-M.18 i dalej.

## Bramki STOP
- Całe zadanie to zmiany w Stripe live i env Vercela — robi wyłącznie tj.

## Weryfikacja
Notatki z realizacji poniżej (id transferu testowego, lista zdarzeń, lista krajów).

## Notatki z realizacji
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.
