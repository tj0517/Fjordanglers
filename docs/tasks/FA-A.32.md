---
id: FA-A.32
title: Supabase-style dashboards — nowy wygląd całego nowego panelu, zakładki w sekcjach (najpierw makiety, potem kod)
stage: A
status: todo
difficulty: XL
model: opus
model_approved:          # Fable tylko po zgodzie tj, wpis „fable by tj <data>"
effort: max
agent: fa-admin
branch: feat/fa-a.32-supabase-style-panel
depends_on: []           # makiety od razu; kod dopiero po bramce „merge B i C" niżej
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 16
owner: tj
---

# FA-A.32 — Supabase-style dashboards

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne; sekcja „Brand" (kolory, fonty, salmon raz na stronę)
- `docs/03-conventions.md`, `docs/05-agent-operations.md` (§2 XL, §3 bramki STOP, §9 tory)
- `docs/brand/` — głos i zasady marki
- `apps/web/src/app/admin/page.tsx` — **wzór tj**: strona główna starego `/admin` („Platform Overview":
  nagłówek z małym labelem nad tytułem, kafelki z liczbami, lista „wymaga uwagi"). Tak ma się czuć nowy panel.
- `apps/admin/src/app/(panel)/layout.tsx`, `apps/admin/src/components/panel-nav.tsx`, `apps/admin/src/lib/sections.ts`,
  `apps/admin/src/lib/panel-page.tsx`, `apps/admin/src/app/globals.css` — dzisiejsza rama panelu
- `apps/admin/src/app/(panel)/**` i `apps/admin/src/components/**` — każdy ekran, który dostaje nowy wygląd
- `docs/design/fa-1.32/` — wzór formatu makiet w repo (pliki `.dc.html` + `README.md`)
- `docs/tasks/FA-A.16.md`, `FA-A.27.md`, `FA-A.29.md` — zadania na torach A/B/C, które zmieniają te same ekrany (patrz „Bramki STOP")

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Nowy panel (`admin.fjordanglers.com`) dziś działa, ale wygląda jak zbiór długich kolumn: karta zapytania to
nagłówek, podsumowanie, oferta, wątek, kompozytor i historia jeden pod drugim. Po zadaniu panel wygląda jak
czysty dashboard w stylu Supabase: stała ramka (boczne menu z ikonami, górny pasek ze ścieżką), nagłówek strony
z tytułem i **zakładkami pod nim — jedna zakładka na jedną czynność**, gęste tabele z cienkimi liniami, spokojne
szarości z granatem FA jako kolorem głównym. Kierunek wizualny bierze z dzisiejszej strony głównej starego `/admin`.
Zmienia się tylko wygląd i układ — co panel robi, jakie dane czyta i kto co widzi, zostaje bez zmian.

Zadanie ma dwie fazy w jednym PR: **(1) makiety** wszystkich ekranów do zatwierdzenia przez tj, **(2) wdrożenie**
zatwierdzonych makiet w `apps/admin`.

## Zakres

### Faza 1 — makiety (start od razu)
- [ ] Odczyt bieżącego stanu: uruchom nowy panel w swoim torze (`scripts/lane.sh up A <branch>`), przejdź każdy
      ekran jako `admin` i jako `staff`, zrób zrzuty 1440 px i 390 px „przed" do `docs/proof/FA-A.32/before/`
- [ ] Zrzut strony głównej starego `/admin` (wzór) do tego samego katalogu
- [ ] Makiety w `docs/design/admin-2026-12/` (HTML, jeden plik na ekran, desktop + telefon) + `README.md` z decyzjami:
  - [ ] rama: boczne menu (ikony + nazwy, zwijane do ikon), górny pasek ze ścieżką (np. Inquiries / John Smith),
        menu telefonu
  - [ ] wspólne klocki: nagłówek strony (label + tytuł + akcja), zakładki, tabela, kafelek liczby, pusty stan,
        błąd, przycisk główny / drugorzędny, plakietka fazy
  - [ ] **Inquiries — lista**: zakładki nad tabelą (propozycja: Active · Waiting on us · Postponed · Closed —
        do decyzji tj), tabela zamiast kart
  - [ ] **Inquiries — karta**: zakładki na czynności (propozycja: Conversation [wątek + kompozytor] · Offer ·
        Guide request · History; nagłówek i podsumowanie nad zakładkami zawsze widoczne)
  - [ ] **Opieka** (`/care` z FA-A.29), **Guides** — lista i karta (propozycja zakładek: Details · Prices ·
        Areas · App & files · Photos), **Pages** (rama wokół edytora z `@fa/ui` — sam edytor bez zmian),
        **Emails**, **Numbers**, **Bot settings** (+ Import), **Login**
- [ ] Opublikuj makiety jako artefakt do przejrzenia i **STOP: zatwierdzenie tj** (patrz niżej)

### Faza 2 — wdrożenie (po obu bramkach STOP)
- [ ] Rebase na `main` z FA-A.16, FA-A.27, FA-A.29 w środku
- [ ] Tokeny w `apps/admin/src/app/globals.css` (`@theme`): szarości, linie, promienie, cienie — zamiast kolorów
      wpisanych w `style={{…}}`
- [ ] Wspólne klocki w `apps/admin/src/components/ui/` (nagłówek strony, zakładki, tabela, kafelek, pusty stan)
- [ ] Nowa rama w `(panel)/layout.tsx` + `panel-nav.tsx`; menu dalej z `sectionsFor(role)` — owner-only chowa się
      jak dziś
- [ ] Zakładki jako linki z adresem (`?tab=…`), renderowane na serwerze: odświeżenie i link wysłany Krzychowi
      otwierają tę samą zakładkę; nieznana wartość → zakładka domyślna; trasy (`/inquiries/[id]` itd.) bez zmian
- [ ] Każdy ekran z listy fazy 1 przepięty na nowe klocki
- [ ] Zrzuty „po" (te same ekrany, te same szerokości) do `docs/proof/FA-A.32/after/`
- [ ] Martwe style i komponenty zastąpione przez nowe — usunięte w tym PR (reguła 9)

## Gotowe, gdy
- [ ] `docs/design/admin-2026-12/` zawiera makietę każdego ekranu z listy fazy 1 (desktop + telefon) i `README.md`;
      w „Notatkach z realizacji" jest data i treść zatwierdzenia tj
- [ ] `git diff --stat origin/main...HEAD` pokazuje zmiany wyłącznie w `apps/admin/**`, `docs/**` — zero plików w
      `packages/**`, `apps/web/**`, `supabase/**`
- [ ] Zero nowych zależności w `apps/admin/package.json` (chyba że tj zgodzi się na konkretną paczkę — zapis w notatkach)
- [ ] Każda zakładka ma własny adres: test (vitest) dla karty zapytania i karty przewodnika — `?tab=offer` renderuje
      ofertę, a nie wątek; `?tab=xyz` renderuje zakładkę domyślną
- [ ] Rola `staff` nie widzi Numbers w menu ani w zakładkach — istniejące testy dostępu (`panel-access`, `care-access`,
      `ask-guide-access`, `guide-management-access` …) przechodzą **bez zmiany asercji**
- [ ] Istniejące testy e2e `apps/admin/e2e/*` przechodzą; jeśli zmienił się tylko selektor (np. element jest w zakładce),
      zmiana testu jest w PR z jednym zdaniem dlaczego — asercja o zachowaniu zostaje ta sama
- [ ] Zrzuty przed/po dla każdego ekranu w 1440 px i 390 px w `docs/proof/FA-A.32/`; brak poziomego przewijania na 390 px
- [ ] `grep -rn "style={{" apps/admin/src` — liczba w raporcie, mniejsza niż na `main` (kolory idą z tokenów)
- [ ] Salmon (`accent`) najwyżej raz na ekranie — sprawdzone na zrzutach „po"

## Poza zakresem
- Zmiana tego, co panel robi: nowe pola, filtry, akcje, liczby, logika faz — każda taka myśl → `docs/deferred-tasks.md`
- `packages/core`, `packages/db`, akcje w `apps/admin/src/actions/*`, migracje
- Wygląd edytora stron z `@fa/ui` (dzieli go stary `/admin`) — tylko rama wokół niego
- Stary `/admin` w `apps/web` i strona publiczna
- Tryb ciemny, przełącznik motywu, wykresy na Numbers (osobne zadanie)
- Ekrany zadań, których jeszcze nie ma w `main` (FA-A.17, A.18, A.19) — dostaną nowy wygląd w swoich zadaniach,
  na klockach z tego PR
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **Zatwierdzenie makiet przez tj** przed pierwszą linią kodu w `apps/admin/src`. W tym m.in.: lista zakładek na
  każdym ekranie, czy Fraunces zostaje w tytułach stron (Supabase używa jednego bezszeryfowego), gdzie ma być ten
  jeden salmon.
- **Merge B i C przed fazą 2.** Tory B i C (i otwarty PR toru A) zmieniają te same ekrany — kod fazy 2 zaczyna się
  dopiero, gdy w `main` są: #305 (FA-A.29, tor B: `panel-nav.tsx`, `sections.ts`, `/care`), #306 + #307 (FA-A.27,
  tor C: `inquiries/[id]/page.tsx`, `history.tsx`, `ask-guide.tsx`, `inquiry-history.ts`) i #308 (FA-A.16:
  `guides/[id]/page.tsx`, sekcje karty przewodnika). Sprawdź: `gh pr view 305 306 307 308 --json state`.
  Nie zmieniaj plików z otwartych PR-ów innych torów (`lanes-out-of-lane-edits`: przepisanie cudzego pliku = STOP).
- **Koordynacja z kolejnymi zadaniami panelu.** Dopóki ten PR jest otwarty, nowe zadania na torach B/C w `apps/admin`
  (FA-A.17, A.18, A.19 i inne) nie ruszają ramy (`layout.tsx`, `panel-nav.tsx`, `globals.css`) — kto merguje drugi,
  rozwiązuje konflikty i puszcza testy.
- Zmiana zachowania czegokolwiek (nie tylko wyglądu) → STOP i pytanie.

## Weryfikacja
```
pnpm --filter @fa/admin typecheck && pnpm --filter @fa/admin lint && pnpm --filter @fa/admin test
pnpm --filter @fa/admin test:e2e
pnpm --filter @fa/admin build          # PC/WSL2: free -g ≥ 8 GiB available, inaczej lane.sh down A
git diff --stat origin/main...HEAD     # tylko apps/admin/** i docs/**
grep -rn "style={{" apps/admin/src | wc -l   # porównaj z main
```

## Notatki z realizacji
2026-12-21 — zadanie dopisane na prośbę tj („Supabase-style dashboards", XL, front, tor A). Wzór: strona główna
starego `/admin`. W chwili zapisu: tor B = FA-A.29 (#305), tor C = FA-A.27 (#306, #307), tor A ma otwarty #308
(FA-A.16) — `lane.sh up A` odmówi, dopóki #308 nie jest zmergowany (otwarty PR na bieżącej gałęzi toru).
