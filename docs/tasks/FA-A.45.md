---
id: FA-A.45
title: Profile przewodników w jednym układzie i prosty edytor profilu
stage: A
status: review
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/guide-profiles
pr: 362
depends_on: [FA-A.44]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 10
owner: tj
pipe:
conflicts_with: []
---

# FA-A.45 — Profile przewodników: about, photos, FAQ, trips

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/05-agent-operations.md` §5
- `apps/web/src/app/(public)/guides/[id]/page.tsx` — profil publiczny
- `apps/admin/src/app/(panel)/guides/[id]/profile/page.tsx` — edytor w panelu
- `packages/db/src/guide-trips.ts`, `packages/db/src/shared/guides/trips.ts` — wycieczki na profilu

## Cel
Każdy profil ma te same cztery sekcje i nie prowadzi poza FjordAnglers. Edytor w panelu zmienia tylko
zdjęcie profilowe, zdjęcie w tle, opis i wycieczki.

## Zakres
- [x] Odczyt bieżącego stanu: profil, edytor, wiersze `guides` na produkcji (odczytem)
- [x] Profil publiczny: about, photos, FAQ, trips; bez linków zewnętrznych, danych kontaktowych i ocen
- [x] Wycieczki = strony z Pages; stare oferty nie trafiają na profil
- [x] Tabela `guide_profile_pages` i funkcja `guide_profile_pages_set` (migracja)
- [x] Edytor: dwa zdjęcia, opis, podpinanie stron
- [x] Stare adresy profili przekierowują na nowe, gdy adres zmieni się w bazie
- [x] Bez logiki sprzed zmiany: `getGuideExperiencePages`, `getGuideLandingPages`, stary formularz usunięte

## Gotowe, gdy
- [x] Profil z wycieczkami renderuje cztery sekcje i żadnego linku zewnętrznego (test)
- [x] Profil działa także przed migracją: wycieczki dobierają się same ze stron, na których jest przewodnik
- [x] `guide_profile_pages` pokazana na czerwono: strona kraju, brak autora, nieznany przewodnik, zapis anonimowy (`guide-profile-pages-access.test.ts`, zielony w CI)
- [ ] Dane na produkcji bez nazw firm i logotypów (SQL uruchamia tj po wdrożeniu)

## Poza zakresem
- Galeria i pozostałe pola przewodnika: zostają w starym panelu
- Publikacja stron Skandynawii i archiwizacja starych ofert: osobne zadanie (PR #361)

## Decyzje
- 2026-12-30, tj: sekcje „about, photos, faq, trips i to tyle”, dla wszystkich przewodników, bez linków, nazw firm
  i logotypów; edytor „wyłącznie zdjęcie profilowe, zdjęcie w tle i opis i jego wycieczki”.
- Wybór agenta, niepotwierdzony przez tj: „wycieczki” to strony z Pages; gdy nic nie podpięto, profil pokazuje
  strony, na których przewodnik już jest; FAQ jest jedno wspólne dla wszystkich.

## Weryfikacja
`pnpm typecheck`, `pnpm lint`, `pnpm knip`, `pnpm test`; e2e panelu `guide-profile.spec.ts`.
