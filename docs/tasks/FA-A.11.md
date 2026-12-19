---
id: FA-A.11
title: Ekran Guides — lista, karta, edycja, potwierdzanie wartości, cennik
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.11-guides-screen
depends_on: [FA-A.10, FA-A.04]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.11 — Ekran Guides

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/admin` — szkielet, menu i strażniki z FA-A.03 i FA-A.04
- FA-A.10 — katalog pól, tabele wartości i cennika, akcje

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu widzi każdego przewodnika z jego danymi i przeklikuje wartości: potwierdza, poprawia albo odrzuca, widząc skąd każda pochodzi. Tu też prowadzi cennik.

## Jak to ma wyglądać
**Propozycja do zatwierdzenia przez tj przed startem.**

**Lista** (`/guides`):
```
Guides                         [Szukaj]  [Kraj ▾] [Status ▾]
Lokalizacje (zakładka, FA-A.17)
------------------------------------------------------------
Josh Hart      NZ · Taupō      aktywny     24/31 ✓   3 do potw.
Seba F.        CL · Natales    aktywny     18/31 ✓   9 do potw.
Andri          IS · Reykjavík  aktywny     12/31 ✓   0 do potw.
```
Kolumna „do potw.” to propozycje czekające na Krzycha; sortowanie domyślne: najwięcej do potwierdzenia na górze.

**Karta** (`/guides/[id]`): grupy pól z FA-A.10 jedna pod drugą. Każde pole:
```
Stawka/umowa · Umowa:  zaakceptowana          ✓ potwierdzone (Krzychu, 18.12)
Sezon · otwarty od:    [ 1 listopada ]   propozycja · WhatsApp 07.09 „we start early Nov”
                                          [Potwierdź] [Popraw] [Odrzuć]
```
Pod grupami Cennik (jak w FA-A.10) z dodawaniem pozycji i liczby osób.

**Stany:** pusta karta nowego przewodnika („Brak danych — czekają na import rozmów”); konflikt dwóch propozycji dla jednego pola → obie widoczne, Krzychu wybiera; zapis nieudany → komunikat przy polu, nic nie znika.

**Czego nie będzie:** obszarów na mapie (FA-A.12), plików i opcji aplikacji przewodników (FA-A.16), masowego „potwierdź wszystko”.

## Zakres
- [ ] Lista z wyszukiwarką, filtrami kraj/status, licznikiem potwierdzonych i czekających.
- [ ] Karta z grupami pól, akcjami potwierdź/popraw/odrzuć i źródłem (link do wiadomości w archiwum, gdy FA-A.13 jest gotowe; do tego czasu sam opis źródła).
- [ ] Edycja cennika: pozycje, ceny per liczba osób, waluta, ważność; podgląd ceny klienta wg reguły z FA-A.10.
- [ ] Dostęp: `requireStaff()`; testy dla `staff`, `admin`, `guide`.
- [ ] Dane z FA-A.10 czyta i zapisuje wyłącznie przez funkcje `@fa/db` po `requireStaff()`; tabele FA-A.10 nie mają polityk RLS dla sesji (decyzja FA-A.10).

## Gotowe, gdy
- [ ] Test e2e (Playwright, lokalnie): `staff` potwierdza propozycję → stan `confirmed`, zdarzenie z jego identyfikatorem, licznik na liście spada o 1.
- [ ] Test e2e: dodanie pozycji cennika z cenami dla 2 i 3 osób → zapis i podgląd ceny klienta zgodny z funkcją z FA-A.10.
- [ ] Red proof: sesja `guide` na `/guides` → „No access”.
- [ ] Zrzuty listy i karty (komputer + telefon) w `docs/proofs/FA-A.11/`.
- [ ] `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Mapa → FA-A.12. Pliki, umowa z dowodem, opcje z aplikacji → FA-A.16. Lokalizacje → FA-A.17.

## Bramki STOP
- Brak zatwierdzonego obrazu ekranu przez tj → nie startuj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm --filter admin test:e2e
```

## Decyzje techniczne
- 2026-12-19 · Brak „potwierdź wszystko” · tj chce, żeby każda wartość była przeklikana; masowe potwierdzanie omija sens zadania.

## Notatki z realizacji
