---
id: FA-M.18
title: Konto wypłat przewodnika (backend) — założenie konta Connect, link do weryfikacji, synchronizacja statusu z webhooka
stage: M
status: dropped
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-m.18-guide-payout-account
depends_on: [FA-M.16, FA-M.17]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 6
owner: tj
---

# FA-M.18 — Konto wypłat przewodnika (backend)

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/adr/0006-guide-prepayment-via-connect.md` — model i kraje
- `docs/02-data-model.md` + `docs/audit/rebuild-audit-db-aug-2026.md` — schemat
- `supabase/migrations/20260904165037_baseline_prod.sql` — `guides.stripe_account_id`, `stripe_charges_enabled`, `stripe_payouts_enabled`, kolumna generowana `payment_ready` (pozostałości po starym modelu, puste)
- `supabase/migrations/20261120000000_add_guide_calendar_sync.sql` — precedens: zmiany na poziomie przewodnika zapisują wiersz `audit_log` w tej samej transakcji (FA-M.08)
- `src/app/api/stripe/webhook/route.ts` — trasa dla endpointu `brilliant-glow`, dziś tylko weryfikuje podpis
- `src/lib/stripe/client.ts`, `src/lib/env.ts`
- Stripe (przez context7 / docs): Accounts v2 (konfiguracja recipient, `stripe_balance.stripe_transfers`), Account Links v2, zdarzenia zmian konta

## Cel
Przewodnik może założyć konto wypłat (Stripe Connect) i przejść weryfikację na stronie Stripe, a FA wie w każdej
chwili, czy na to konto można już przelać przedpłatę. Status przychodzi ze Stripe, nie jest ustawiany ręcznie.
To fundament dla przelewu w FA-M.20 i sekcji w panelu w FA-M.19.

## Zakres
- [ ] Odczyt bieżącego stanu: zapytanie na prod o kolumny `guides` związane ze Stripe i liczbę niepustych `stripe_account_id`; `grep -rn "stripe_account_id\|stripe_payouts_enabled\|payment_ready" src`.
- [ ] Migracja: wykorzystaj istniejące `guides.stripe_account_id` (unikalne) i `stripe_payouts_enabled` (= przelewy i wypłaty aktywne); dodaj kolumnę ze stanem konta wypłat (`none | onboarding | active | restricted`) i czasem ostatniej synchronizacji. `stripe_charges_enabled` nie jest używane w nowym modelu — nie ruszać, wpis do deferred.
- [ ] Akcja (warstwa danych, `requireGuide()` albo `requireAdmin()`): utwórz konto Connect dla przewodnika (Accounts v2, konfiguracja recipient z prośbą o przelewy, kraj z `guides.country`, tylko kraje z ADR-0006) i zwróć jednorazowy link do weryfikacji; ponowne wywołanie dla istniejącego konta zwraca nowy link, nie zakłada drugiego konta.
- [ ] Odmowa dla kraju spoza listy z ADR-0006 — czytelny błąd, bez wywołania Stripe.
- [ ] `/api/stripe/webhook`: obsługa zdarzeń zmiany konta (które dokładnie — z dokumentacji, zapisane w notatkach) → aktualizacja stanu konta przewodnika + wiersz `audit_log` w tej samej transakcji; idempotentnie (to samo zdarzenie dwa razy = jeden zapis).
- [ ] Typy zregenerowane.

## Gotowe, gdy
- [ ] Migracja w `supabase/migrations/`, stan lokalnie po `db reset` pokazany zapytaniem (wynik wklejony).
- [ ] Test: akcja dla przewodnika z krajem IS wywołuje Stripe (fake) z konfiguracją recipient i zapisuje `stripe_account_id`; drugie wywołanie nie zakłada drugiego konta.
- [ ] Red proof: przewodnik z krajem CL → błąd, zero wywołań Stripe (test).
- [ ] Red proof: przewodnik A nie może utworzyć linku dla przewodnika B (test autoryzacji).
- [ ] Test webhooka: zdarzenie „konto aktywne” → stan `active`, `stripe_payouts_enabled = true`, jeden wiersz `audit_log`; to samo zdarzenie drugi raz → nadal jeden wiersz; zły podpis → 400.
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone na head (`check`, `knip`, `db`, `secrets`).

## Poza zakresem
- UI w panelu przewodnika i adminie → FA-M.19.
- Link z podziałem, przelew, zwroty → FA-M.20, FA-M.21.
- Usunięcie `stripe_charges_enabled` / `payment_ready` → deferred.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia; kolejność migracja → kod (`docs/05-agent-operations.md` §3); PR nie idzie do merge przed zastosowaniem migracji.
- Każde wywołanie Stripe tylko w trybie testowym albo fake; żadnych kont live. Nie czytać `.env*`.
- Zmiana ustawień endpointu `brilliant-glow` lub sekretów → stop, robi tj.
- Stan bazy tylko z bieżącego odczytu, nigdy z pamięci, notatek ani pliku typów.

## Weryfikacja
```
pnpm test -- --run stripe guide payout
pnpm exec tsc --noEmit && pnpm lint && pnpm knip
ls supabase/migrations | tail -3
```

## Notatki z realizacji
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.
