---
id: FA-A.04
title: Role w nowym panelu — konto Krzycha (`staff`), Numbers tylko dla właściciela
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.04-admin-roles
depends_on: [FA-A.03]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 6
owner: tj
pr: 269
---

# FA-A.04 — Role i konto Krzycha

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/web/src/lib/auth/guards.ts` (`requireAdmin`), `packages/db` (`isAdminUser`), definicja `profiles.role` w migracjach — dziś istnieją tylko role `admin` i `guide`
- polityki RLS odwołujące się do `profiles.role` — przeczytać z migracji i z bazy lokalnej, zanim cokolwiek zmienisz
- `apps/admin` — strażnik i menu z FA-A.03

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu dostaje własne konto i pracuje w nowym panelu na Inquiries, Guides, Pages i ustawieniach
bota. Sekcję Numbers widzi tylko tj. Każda akcja w panelu jest zapisana z osobą, która ją wykonała —
dziś wszystkie 1 009 zdarzeń administracyjnych pochodzi z jednego konta. Stary panel `/admin`
zostaje dostępny wyłącznie dla tj, bo ma widoki finansowe.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-16 (kto co widzi).

**Kto i po co:** Krzychu prowadzi przewodników i dane, tj sprzedaż i liczby.

**Krok po kroku:**
1. Krzychu loguje się na swoje konto w nowym panelu.
2. W menu widzi: Inquiries, Guides, Pages, Bot settings. Numbers nie ma na liście.
3. tj po zalogowaniu widzi wszystkie pięć sekcji.

```
Krzychu:  Inquiries | Guides | Pages | Bot
tj:       Inquiries | Guides | Pages | Numbers | Bot
```

**Stany:**
- Krzychu wpisuje adres Numbers ręcznie: ekran „No access”, bez danych.
- Krzychu wchodzi na stary panel `/admin`: brak dostępu, jak każde konto bez roli admin.
- Konto przewodnika w nowym panelu: „No access” (bez zmian względem FA-A.03).

**Czego nie będzie:** ekranu do zarządzania użytkownikami i rolami, uprawnień do edycji per sekcja (odłożone przez tj), zmian w aplikacji przewodników.

## Zakres
- [ ] Odczyt bieżącego stanu: definicja `profiles.role` (typ, ograniczenie), lista polityk RLS i funkcji używających roli, lista miejsc w kodzie porównujących rolę z `'admin'` — do raportu, przed migracją.
- [ ] Migracja: nowa wartość roli `staff`. Żadna istniejąca polityka RLS ani strażnik nie zaczyna jej przepuszczać.
- [ ] `@fa/core` albo `@fa/db` (tam, gdzie po FA-A.02 leży strażnik): `requireStaff()` (rola `admin` lub `staff`) i `requireOwner()` (rola `admin`); `requireAdmin()` starego panelu bez zmian.
- [ ] `apps/admin`: menu i trasy według roli; Numbers za `requireOwner()`.
- [ ] Zdarzenia i wpisy audytu z nowego panelu zapisują identyfikator zalogowanej osoby.
- [ ] Instrukcja dla tj: jak założyć konto Krzycha i nadać rolę (kroki w panelu Supabase albo gotowe zapytanie do wykonania przez tj) — agent tego nie wykonuje.

## Gotowe, gdy
- [ ] Red proof Numbers: test z sesją `staff` na trasie Numbers → „No access” i 0 zapytań do danych; z sesją `admin` → render.
- [ ] Red proof starego panelu: test `requireAdmin()` z rolą `staff` → odmowa.
- [ ] Red proof bazy: na lokalnej bazie, jako użytkownik z rolą `staff` przez klienta z kluczem publicznym, SELECT z tabel chronionych politykami „tylko admin” zwraca 0 wierszy albo błąd (lista tabel i wynik wklejone).
- [ ] `supabase db reset` przechodzi, `db diff --local` pusty, typy bez dryfu.
- [ ] Test: akcja wykonana z sesji `staff` zapisuje zdarzenie z identyfikatorem tej osoby, nie konta tj.
- [ ] Po wdrożeniu (odczyt SELECT, wkleja tj albo planer): `select role, count(*) from profiles group by 1` pokazuje dokładnie jedno konto `staff`.

## Poza zakresem
- Uprawnienia do edycji per sekcja → odłożone przez tj 2026-12-16.
- Ekran zarządzania kontami.
- Zmiana roli tj albo przebudowa ról w starym panelu.
- Powiadomienia dla Krzycha.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod: decyzja tj (`docs/05-agent-operations.md` §3).
- Założenie konta Krzycha i nadanie roli to zapis na produkcji — robi tj. Agent przygotowuje instrukcję i czeka.
- Jeśli odczyt stanu pokaże politykę RLS albo funkcję, która po dodaniu wartości `staff` zmienia zachowanie — STOP i raport przed migracją.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-17 · Nowa rola `staff` dla Krzycha; tj zostaje `admin` · dzięki temu żaden istniejący strażnik ani polityka nie zmienia znaczenia, a stary panel z widokami finansowymi pozostaje tylko dla tj · odrzucono: Krzychu jako `admin` plus nowa rola `owner` dla tj (wymaga zmiany wszystkich istniejących sprawdzeń i otwiera Krzychowi stary panel).
- 2026-12-17 · Zadanie stoi w fundamencie, przed sekcjami, bo tor Krzycha (FA-A.10–A.19) zaczyna się od jego konta.
- 2026-12-19 · `staff` przy zaproszeniu przewodnika dostaje istniejący wynik `account_is_admin` · prompt zadania; ekran nie potrzebuje nowego komunikatu · odrzucono: nowy kod odmowy.
- 2026-12-19 · `requireOwner()` woła `requireAdmin()` · dziś właściciel to jedyne konto `admin`, a osobna nazwa mówi, po co jest sprawdzenie · odrzucono: kopia tego samego warunku.
- 2026-12-19 · `adminPage()` zastąpione przez `staffPage()` i `ownerPage()`; funkcja strony dostaje `userId` zalogowanej osoby · sprawdzenie i tożsamość są w jednym miejscu, strona nie może wziąć jednego bez drugiego · odrzucono: osobny odczyt użytkownika w każdej stronie.
- 2026-12-19 · „No access” na Numbers dla `staff` pokazuje się w treści panelu, z menu obok · layout nie zna adresu strony, a Krzychu ma dokąd wrócić · odrzucono: pełny ekran jak dla konta przewodnika (tam nie ma menu, bo nie ma sekcji).
- 2026-12-19 · Nowe testy roli `staff` na prawdziwej lokalnej bazie stoją w `packages/db` · tylko tam wolno importować klienta Supabase · odrzucono: testy w `apps/admin`.

## Notatki z realizacji
- 2026-12-16, tj: Krzychu widzi Inquiries, Guides + Lokalizacje, Pages, Ustawienia bota; Liczby tylko tj; Krzychu dostaje własne konto.
- 2026-12-19, tj po podglądzie: „No access” na Numbers zostaje w treści panelu, z menu obok; w nagłówku panelu e-mail Krzycha.
- 2026-12-19, tj: kolejność wdrożenia — merge PR #269, `deploy-db.yml` z trzema migracjami, potem konto Krzycha.
- 2026-12-19, odbiór, PR #269: 9 z 10 kryteriów udowodnione na `37b9a7c9` (CI, testy, red proofs, zrzuty, odczyt produkcji). Otwarte do wdrożenia: `select role, count(*) from profiles group by 1` z dokładnie jednym `staff` — wkleja tj.
