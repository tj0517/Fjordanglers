---
id: FA-M.19
title: Panel przewodnika — sekcja „Get paid through FjordAnglers” (status konta, przycisk weryfikacji); status w adminie przewodnika
stage: M
status: dropped
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.19-guide-payout-ui
depends_on: [FA-M.18]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 3
owner: tj
---

# FA-M.19 — Sekcja wypłat w panelu przewodnika

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md` (§9–10: lokalny stack, dowody)
- `docs/adr/0006-guide-prepayment-via-connect.md`
- `docs/tasks/FA-M.13.md`, `docs/tasks/FA-M.14.md` — panel przewodnika i jego konwencje (banery, „Connect” w koncie)
- akcja i stany konta z FA-M.18

## Cel
Przewodnik w swoim koncie widzi, czy może dostawać przedpłatę przez FjordAnglers, i jednym przyciskiem przechodzi
do weryfikacji Stripe. FA w adminie przewodnika widzi ten sam stan, żeby wiedzieć, czy dla danego przewodnika
link z podziałem w ogóle jest możliwy.

## Zakres
- [ ] Odczyt bieżącego stanu: strona konta przewodnika (sekcja „Connect” kalendarza z FA-M.13) i karta przewodnika w adminie.
- [ ] Sekcja w koncie przewodnika: stan `none` → przycisk „Set up payouts”; `onboarding`/`restricted` → „Finish verification” + krótka informacja; `active` → potwierdzenie; kraj spoza listy → informacja, że przedpłata przez FA nie jest dostępna w jego kraju, bez przycisku. Teksty po angielsku, ton jak reszta panelu.
- [ ] Powrót ze Stripe (return / refresh URL) ląduje z powrotem w koncie z odświeżonym stanem.
- [ ] Admin przewodnika: odznaka stanu konta wypłat (tylko odczyt).

## Gotowe, gdy
- [ ] Testy komponentu dla czterech stanów + kraju spoza listy (tekst i obecność przycisku).
- [ ] Spacer na lokalnym stacku (Stripe test / fake): `none` → klik → przekierowanie na URL z akcji; zrzuty w `.playwright-mcp/FA-M.19/` (albo `.fa-proofs/FA-M.19/`), ścieżki w raporcie.
- [ ] Brak `.from(` w `src/app/**` w diffie (grep z project rules).
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone na head.

## Poza zakresem
- Logika konta i webhook → FA-M.18. Link z podziałem → FA-M.20.
- Przebudowa wyglądu panelu.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Dev server tylko z URL bazy 127.0.0.1/localhost potwierdzonym przed pierwszym krokiem w przeglądarce (`scripts/dev-preflight.sh`). Nie czytać `.env*`.
- Stripe wyłącznie w trybie testowym albo fake.

## Weryfikacja
```
pnpm test -- --run dashboard payout
pnpm exec tsc --noEmit && pnpm lint && pnpm knip
git diff main...HEAD -- 'src/app/**' | grep -n '^+.*\.from('
```

## Notatki z realizacji
- **2026-12-16, tj:** wstrzymane — szukamy uniwersalnego rozwiązania wypłat.
- 2026-12-23: zdjęte z tablicy (tj) razem z całym planem wypłat przez Stripe Connect (FA-M.17–M.22); nowe rozwiązanie dostanie nowe zadania.
