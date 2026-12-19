---
id: FA-A.03
title: Nowy panel — szkielet `apps/admin` na `admin.fjordanglers.com`, logowanie, puste sekcje
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-admin
branch: feat/fa-a.03-admin-skeleton
depends_on: [FA-A.02]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 6
owner: tj
pr: 264
---

# FA-A.03 — Nowy panel: szkielet i logowanie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/adr/0002-monorepo-shared-data-layer.md` — dwa projekty Vercel, wspólny Supabase, adres `admin.fjordanglers.com`
- `apps/web/src/proxy.ts`, `packages/db/src/auth/guards.ts` (`requireAdmin`, `isAdminRequest`), `packages/db` (klienci, `isAdminUser`) — jak dziś działa sesja i sprawdzenie roli
- `apps/web/src/app/login`, `apps/web/src/app/admin/layout.tsx` — obecne logowanie i powłoka starego panelu (wzorzec kolorów i fontów)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Powstaje adres nowego panelu, na który tj się loguje i widzi menu z pięcioma sekcjami. Sekcje są
jeszcze puste — wypełniają je kolejne zadania. Stary panel pod `/admin` działa bez zmian, więc oba
można oglądać obok siebie.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-16/17 (sekcje i kolejność); wygląd szkieletu — założenie do potwierdzenia przy review (niżej).

**Kto i po co:** tj (później też Krzychu) wchodzi na adres panelu, żeby pracować na zapytaniach, przewodnikach i liczbach.

**Krok po kroku:**
1. Wejście na `admin.fjordanglers.com` bez sesji → ekran logowania (e-mail i hasło, te same konta co dziś).
2. Po zalogowaniu konto z rolą admin widzi panel otwarty na Inquiries.
3. Menu: Inquiries, Guides, Pages, Numbers, Bot settings. Każda sekcja pokazuje nazwę i napis, że jest w budowie.
4. Wylogowanie wraca na ekran logowania.

```
+--------------------------------------------------+
| FjordAnglers Admin                    tj  Log out|
+-----------+--------------------------------------+
| Inquiries |  Inquiries                           |
| Guides    |                                      |
| Pages     |  Nothing here yet.                   |
| Numbers   |                                      |
| Bot       |                                      |
+-----------+--------------------------------------+
Telefon: menu zwinięte do paska u góry, treść w jednej kolumnie.
```

**Stany:**
- Bez sesji: każdy adres panelu prowadzi na logowanie i po zalogowaniu wraca tam, dokąd szedł.
- Zalogowany przewodnik albo konto bez roli admin: ekran „No access” z wylogowaniem, bez menu.
- Błędne hasło: komunikat pod formularzem, bez zdradzania, czy konto istnieje.

**Czego nie będzie:** rejestracji, resetu hasła (zostaje na stronie głównej), żadnych danych w sekcjach, konta Krzycha i ukrywania Numbers (FA-A.04).

**Założenia planera (tj potwierdza albo poprawia przy review):** język panelu angielski, jak dziś; kolory i fonty jak w starym panelu; menu z boku na komputerze.

## Zakres
- [ ] Odczyt bieżącego stanu: jak `proxy.ts` i `requireAdmin` sprawdzają sesję i rolę; na jakiej domenie ustawiane są ciasteczka sesji (do raportu — czy logowanie na subdomenie wymaga osobnej sesji).
- [ ] Aplikacja `apps/admin` (Next.js, ta sama wersja co `apps/web`), w turbo i w CI (`typecheck`, `lint`, `build`).
- [ ] Logowanie przez ten sam Supabase Auth; strażnik roli w layoucie i w `proxy.ts` aplikacji; cała aplikacja z nagłówkiem `noindex`.
- [ ] Menu z pięcioma sekcjami i pustymi stronami; układ na telefon w jednej kolumnie.
- [ ] Instrukcja dla tj w PR: nowy projekt w Vercelu (Root Directory `apps/admin`), subdomena, lista zmiennych środowiskowych potrzebnych tej aplikacji — same nazwy, bez wartości.

## Gotowe, gdy
- [ ] Test: żądanie dowolnej trasy panelu bez sesji → przekierowanie na logowanie z parametrem powrotu (nazwa testu w raporcie).
- [ ] Red proof strażnika: sesja konta z rolą `guide` → ekran „No access”, żadna sekcja się nie renderuje (test); sesja admina → sekcja się renderuje.
- [ ] `grep -rn "@supabase" apps/admin/src` = 0 (dostęp tylko przez `@fa/db`); `pnpm lint` zielony.
- [ ] Zrzuty ekranu z lokalnego uruchomienia: logowanie, panel na komputerze, panel na szerokości 390 px (w `.fa-proofs/`).
- [ ] CI na head PR zielone; build `apps/web` bez zmian w liście tras.
- [ ] Po wdrożeniu (wkleja tj): `curl -I https://admin.fjordanglers.com/` → przekierowanie na logowanie; nagłówek `x-robots-tag: noindex`.

## Poza zakresem
- Role, konto Krzycha, ukrycie Numbers → FA-A.04.
- Treść sekcji → FA-A.10 i dalej.
- Przenoszenie tras starego `/admin` — stary panel zostaje nietknięty.
- Crony i webhooki — zostają w `apps/web`.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Projekt w Vercelu, subdomenę w DNS i zmienne środowiskowe ustawia tj. Agent nie tworzy projektu, nie dodaje domeny, nie ustawia sekretów. Pokaż instrukcję i czekaj.
- `.env.local` nie jest kopiowany do worktree; lokalne uruchomienie tylko na lokalnym Supabase z flagami fake.
- Jeśli logowanie na subdomenie wymaga zmiany ustawień Supabase Auth (dozwolone adresy przekierowań) — to zmiana na prod: pokaż dokładnie co i czekaj; robi tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
```

## Decyzje techniczne
- 2026-12-17 · Własny ekran logowania w `apps/admin`, bez współdzielenia sesji ze stroną główną · osobna domena to osobne ciasteczka; wspólna sesja wymagałaby zmiany domeny ciasteczek na produkcji dla wszystkich użytkowników, w tym przewodników · odrzucono: ciasteczko na `.fjordanglers.com`.
- 2026-12-17 · Adres `admin.fjordanglers.com` z ADR-0002.
- 2026-12-19 · Praca w głównym checkoucie na domyślnym stacku (API 54421), nie w torze · zadania nie ma w `envs.lanes` · odrzucono: osobny worktree z torem.
- 2026-12-19 · Kryteria poszerzone: red proofs dla parametru powrotu, sesji anglera i braku zmiennych env (fail-closed); grep `@supabase` dostaje red proof lintem · sam zielony wynik nie dowodzi, że strażnik działa.
- 2026-12-19 · `curl` na prawdziwej domenie sprawdzany lokalnie na `next start`; sprawdzenie na produkcji robi tj po merge'u · domena powstaje dopiero po wdrożeniu.
- 2026-12-19 · Rolę sprawdza layout i każda strona (`adminPage()`), raz na żądanie · Next nie uruchamia strony wewnątrz layoutu · odrzucono: samo sprawdzenie w layoucie.
- 2026-12-19 · „Log out” kończy tylko sesję panelu (`scope: 'local'`) · zadanie zabrania zmian w logowaniu strony, a wylogowanie globalne zamykałoby też sesję na stronie i innych urządzeniach · odrzucono: domyślne `global`.
- 2026-12-19 · Brak zmiennych Supabase → 503 na każdym adresie, także na logowaniu · odrzucono: przepuszczanie jak w `apps/web`.
- 2026-12-19 · Każda odmowa logowania ma jeden komunikat; osobny tylko, gdy Supabase Auth nie odpowiada albo ogranicza liczbę prób.
- 2026-12-19 · Panel potrzebuje dwóch zmiennych (adres i klucz anon); build w CI dostaje tylko te dwie · odrzucono: kopię całego `.env.test`.
- 2026-12-19 · Konto `guide` do testu robi `packages/db/src/testing/role-user.ts` · w `apps/admin` nie ma `.from(` ani `@supabase/*`, także w testach.
- 2026-12-19 · Fonty, ikona i logo skopiowane do `apps/admin` · import z katalogu drugiej aplikacji omijałby Ignored Build Step · wspólny pakiet UI to osobna decyzja.
- 2026-12-19 · Testy panelu używają tego samego setupu co strona i `packages/db` (jeden `.env.test`, jeden bezpiecznik localhost).

## Notatki z realizacji
- 2026-12-16, tj: sekcje panelu — Inquiries, Guides (+ Lokalizacje), Pages, Liczby, Ustawienia bota.
- 2026-12-17, tj: nowy panel jako osobny projekt na Vercelu z tego samego repo, stary działa równolegle.
- 2026-12-19, tj: GitHub MCP miał złe dane logowania — push, PR i CI przez `gh`; model sesji: Opus (zadanie wskazuje sonnet).
- 2026-12-19, tj po podglądzie: w górnym pasku zamiast tekstu „FjordAnglers Admin” nasze logo, na ciemnym pasku biała wersja, plik skopiowany do `apps/admin`; ekran logowania bez zmian; reszta wyglądu bez zmian.
- 2026-12-19, tj po drugim podglądzie (pasek z logo): „akceptuje”. Nagłówek otwartego menu na telefonie (nadal tekst „FjordAnglers Admin”) — pytanie otwarte.
- 2026-12-19, tj: nagłówek otwartego menu na telefonie zostaje tekstem „FjordAnglers Admin”; kwestie designu na razie drugorzędne, najpierw działające MVP.
- 2026-12-19, odbiór, PR #264: kryteria udowodnione na `666e78ce` (CI, testy panelu 26/26, red proofs, zrzuty, lista tras). Otwarte do wdrożenia: `curl -I https://admin.fjordanglers.com/` — wkleja tj.
