---
id: FA-A.22
title: Lista Inquiries — nowe na górze, faza, ostatnia wiadomość, podsumowanie, Odłożone schowane
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.22-inquiries-list
pr: 284
depends_on: [FA-A.21, FA-A.03]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.22 — Lista Inquiries

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `apps/admin` po FA-A.03/A.04; stary `apps/web/src/app/admin/inquiries` jako punkt odniesienia (nie kopiować)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Pierwsza rzecz po otwarciu nowego panelu: lista zapytań. Nowe na górze, a każdy wiersz mówi, kto to jest, jaka jest faza, jaka była ostatnia wiadomość i co w jednym zdaniu napisało AI. Odłożone i zakończone są schowane na dole. Listę zawężają cztery rzeczy: szukanie, faza, kraj i „Waiting for us”. W tym zadaniu lista służy tylko do czytania.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-20.
```
Inquiries                                               Search
Phase ▾   Country ▾   Waiting for us
---------------------------------------------------------------
John P.    NZ · 2 anglers · 3 days     New              2h ago
  ✉ Client: “Is February ok for Taupō?”
  Chce 2 dni z łodzi w lutym, czeka na cenę
Maria K.   IS · 4 anglers              Waiting guide    yesterday
  ✉ You: “We are checking the dates with the guide.”
---------------------------------------------------------------
Postponed (6) ▸
Closed (194) ▸
```
- **Lista główna:** tylko fazy otwarte: New, Collecting info, Waiting guide, Offer presented, Awaiting payment. New na górze, potem reszta; w każdej grupie najpierw ostatnia aktywność.
- **Wiersz:** imię; kraj, liczba wędkarzy, długość wyjazdu; faza; czas ostatniej aktywności; ostatnia wiadomość z kanałem i autorem; jedno zdanie podsumowania AI. Faktu o wyjeździe, którego nikt nie zna, nie ma w wierszu.
- **Ostatnia wiadomość:** od klienta („Client”), od nas („You”) albo od przewodnika („Guide”); nasza do przewodnika ma podpis „You to guide”. Szkice się nie liczą. Gdy nie ma żadnej, widać tekst z formularza.
- **Brak podsumowania:** linijki po prostu nie ma (dziś normalny stan na produkcji).
- **Postponed (n):** zwinięte, najbliższy powrót na górze, a przy tej samej dacie ostatnia aktywność („client wrote” nie zmienia miejsca); po rozwinięciu wiersz ma też datę powrotu. Gdy klient napisał w trakcie odłożenia, „client wrote” stoi w wierszu i w zwiniętym nagłówku.
- **Closed (n):** zwinięte; Paid, Completed, Lost i Cancelled, każde z fazą.
- **Search** po imieniu i mailu. **Phase** i **Country**: jedna wartość. **Waiting for us**: przełącznik — otwarte zapytania, w których ostatnia wiadomość w rozmowie z klientem jest od klienta, albo New bez żadnej wiadomości. Filtry i szukanie łączą się, obejmują też zwinięte sekcje, a liczby w nagłówkach mówią, ile pasuje.
- **Wiersze nie są klikalne** do FA-A.23. **Kropki i filtra Unread nie ma**; przychodzą razem z kartą.
- **Nic do pokazania:** „No inquiries”. **Nieudany odczyt** to błąd, nigdy pusta lista.
- **Telefon:** te same dane, jedno pod drugim. Interfejs po angielsku, podsumowania po polsku.

## Zakres
- [x] Jedno zapytanie o listę we wspólnej warstwie danych, strzeżone przez wołającego jak Guides; zwraca tylko to, co ekran pokazuje albo przeszukuje.
- [x] Ostatnia wiadomość poprawna dla każdego zapytania mimo limitu 1000 wierszy API, bez zapytania na każdy wiersz i bez migracji.
- [x] Kraj, liczba osób i długość wyjazdu według kolejności z FA-A.21 (poprawka człowieka → AI → formularz), tym samym kodem. Filtr kraju używa kraju z wiersza.
- [x] Strona i komponenty w `apps/admin` za `staffPage()`, filtry w adresie jak na Guides.
- [x] Testy z kryteriów.

## Gotowe, gdy
- [x] E2e: nowe zapytanie jest na górze listy głównej; odłożonego i zakończonego tam nie ma, są po rozwinięciu sekcji.
- [x] Testy kolejności: New najpierw, potem ostatnia aktywność; szkic nie podnosi zapytania.
- [x] Testy ostatniej wiadomości: klient, my, przewodnik, pominięty szkic, brak wiadomości → tekst z formularza.
- [x] Red proof limitu 1000: przy ponad 1000 wiadomości lokalnie ostatnia jest poprawna dla każdego zapytania; ten sam test pada na zwykłym pojedynczym odczycie.
- [x] Testy każdego filtra, dwóch filtrów razem i liczb w nagłówkach sekcji.
- [x] „Waiting for us”: klient pisał ostatni — jest; my — nie ma; New bez wiadomości — jest; późniejsza wiadomość przewodnika nic nie zmienia; zakończone — nie ma.
- [x] Wiersze bez podsumowania, kraju albo długości nie mają pustych etykiet ani kresek.
- [x] Red proof dostępu: przewodnik, wędkarz i anonim nie dostają nic, a zapytanie o listę nie rusza; admin i staff widzą listę.
- [x] Nieudany odczyt bazy pokazuje błąd, nie „No inquiries”.
- [x] Zrzuty, komputer i telefon: lista, obie sekcje rozwinięte, filtr, stan pusty, błąd — w ignorowanym przez git `.fa-proofs/FA-A.22/` (zrzutów nie commitujemy, tj 2026-11-29).
- [x] Typecheck, lint, test, build i knip zielone; CI zielone na ostatnim commicie.

## Poza zakresem
- Karta, otwieranie wiersza, zmiana fazy, kropka i filtr Unread → FA-A.23. Pisanie i wysyłanie → FA-A.24. Licznik ciszy, przypomnienia, powrót Odłożonych → FA-A.25.
- Włączenie `AI_PHASE_ENABLED` i zmiany w pisaniu podsumowań; wiadomości niedopasowane, kalendarz i reszta starej listy; stary panel; migracje.

## Bramki STOP
- Podgląd na żywo przed prośbą o review: tj ogląda kolejność, filtry, Postponed i Closed, szerokość telefonu.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-20 · Ostatnią wiadomość wybiera baza w tym samym odczycie co zapytania (osadzone `messages` z limitem 1 na zapytanie) · liczba wiadomości przestaje mieć znaczenie, bez migracji i bez zapytania na wiersz · odrzucono: stronicowanie całej tabeli wiadomości (przenosi wszystkie treści) i widok w bazie (migracja).
- 2026-12-20 · Lista w `@fa/core/inquiries/list`, bez wejścia dla przeglądarki · potrzebuje faz i reguł wyjazdu, które tam są; komponent kliencki z tym importem nie zbuduje się · odrzucono: `@fa/db`, które nie może importować `@fa/core`.
- 2026-12-20 · Kolejność faktów z FA-A.21 wyjęta do `knownTrip()`, dopasowanie oferty do `matchExperiences()`, stronicowanie z Guides do `@fa/db/read-all` · jeden kod reguły dla lejka i listy · odrzucono: druga wersja w liście.
- 2026-12-20 · Liczą się wiadomości `sent`, `delivered`, `read`, `received`; `queued` i `failed` traktujemy jak szkic · do nikogo nie dotarły.
- 2026-12-20 · Ostatnia aktywność = ostatnia wiadomość, a bez niej chwila przyjścia zapytania · czas w wierszu zgadza się z wiadomością pod nim.
- 2026-12-20 · „New bez żadnej wiadomości” = bez wiadomości w rozmowie z klientem · inaczej wiadomość od przewodnika zdjęłaby zapytanie z „Waiting for us”, a ma nic nie zmieniać.
- 2026-12-20 · Przeglądarka dostaje najwyżej 240 znaków ostatniej wiadomości, w jednej linii · najdłuższa na produkcji ma 12 214 znaków.
- 2026-12-20 · Nieznana faza albo kraj w adresie nie filtruje · inaczej pole mówiłoby „All countries” nad pustą listą.

## Notatki z realizacji
- 2026-12-16, tj: po otwarciu panelu nowe zapytania, ostatnia wiadomość, faza, jedno podsumowanie.
- 2026-12-20, tj: filtry listy to faza, kraj, „czeka na nas” i nieprzeczytane (O-65).
- 2026-12-20, tj: zakończone zapytania są zwinięte na dole listy.
- 2026-12-20, tj: kropka „nieprzeczytane” gaśnie po otwarciu zapytania, osobno dla każdej osoby.
- 2026-12-20, tj: kropka i filtr Unread przychodzą razem z kartą (FA-A.23); do tego czasu wiersze nie są klikalne.
- 2026-12-20, tj: podgląd obejrzany, wygląd zostaje.
- 2026-12-20, tj: „1 angler” zostaje na liście także wtedy, gdy nikt nie podał liczby; poprawka zostaje w `docs/deferred-tasks.md`.
- 2026-12-20, tj: nasza wiadomość do przewodnika ma podpis „You to guide”.
- 2026-12-20, tj: Postponed — najbliższy powrót na górze.
- 2026-12-20, odebrane przez tj. PR #284; 11 z 11 kryteriów udowodnione, CI zielone na `beadd3bd`, podgląd obejrzany przez tj, dwie poprawki po podglądzie („You to guide”, Postponed od najbliższego powrotu).
