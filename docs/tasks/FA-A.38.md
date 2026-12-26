---
id: FA-A.38
title: Obsługa klienta na karcie — maile ze skrzynki, pisanie bez AI, zmiana dat, usuwanie, Trustpilot po wyjeździe, problemy z wyjazdów
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.38-client-handling (code) · db/fa-a.38-client-handling (migration)
pr: 349, 351
depends_on: [FA-A.36, FA-A.37, FA-M.24]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 16
owner: tj
pipe: A
conflicts_with: [FA-A.36, FA-A.37, FA-A.42, FA-M.24]
---

# FA-A.38 — Obsługa klienta na karcie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md`, `docs/05-agent-operations.md` §3 — konwencje, schemat, bramki
- `apps/web/src/app/api/webhooks/email-inbound/route.ts`, `apps/web/src/lib/inquiry-matcher.ts` — przyjmowanie maili i kopii wysłanych ze skrzynki
- `docs/deferred-tasks.md`, wiersze FA-1.49, FA-A.20 i FA-7.19 — znane luki w tym miejscu
- `apps/admin/src/components/inquiries/composer.tsx`, `packages/core/src/messages/card-reply.ts` — pole odpowiedzi
- `supabase/migrations/20261221120000_fa_a29_post_deposit_care.sql`, `docs/tasks/FA-A.34.md` — potwierdzone daty, dziś nie do zmiany
- `apps/admin/src/components/care/` — ekran „Opieka”
- `docs/tasks/FA-M.24.md` — trasa i wysyłka powiadomienia do przewodnika
- `apps/web/src/app/admin/inquiries/[id]/ReviewLinkGenerator.tsx`, `apps/web/src/actions/reviews.ts` — własny formularz opinii

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Karta klienta pokazuje całą rozmowę, także maile napisane prosto ze skrzynki, i pozwala załatwić na miejscu to, do czego dziś trzeba starego panelu albo czego nie da się zrobić wcale.

## Jak to ma wyglądać
Obraz zatwierdzony przez tj 2026-12-25. Dla tj i Krzycha, chyba że napisano inaczej.

**A. Maile pisane ze skrzynki.** Zoho przesyła kopie naszych wysłanych maili do Resend.
- Mail do klienta sam dołącza do jego rozmowy, jako wysłany przez nas.
- Mail do przewodnika dołącza do rozmowy klienta, którego dotyczy, jako wysłany przez nas, z widocznym „To guide: <imię>”.
- Nie ma listy „Unassigned” ani nowego ekranu na maile. Kopia, której nie da się przypisać na pewno, nie trafia na żadną kartę i nie widać jej w nowym panelu, jak dziś.

**B. Pisanie bez AI.** Pole odpowiedzi jest od razu otwarte: piszesz i wysyłasz. „Generate draft” zostaje obok jako pomoc. Gdy coś już napisałeś, panel pyta, zanim zastąpi tekst szkicem.

**C. Zmiana potwierdzonych dat.** Przy datach jest „Change dates”. Po zapisaniu panel pyta: „Notify the guide about the new dates?” z „Notify” i „Not now”. Historia pokazuje stare daty, nowe, kto i kiedy zmienił. Przypomnienia w „Opiece” liczą się od nowych dat.
- Powiadomienie mówi „Trip dates changed” i podaje nowe daty, bez nazwiska klienta.
- Gdy przewodnik nie ma konta albo ma wyłączone powiadomienia, w miejscu „Notify” jest powód.
- Odhaczone kontakty zostają odhaczone po zmianie dat.
- Wyjazd „Completed”, który dostaje daty jeszcze przed nami, wraca do „Paid”: przypomnienia liczą się od nowych dat, sam kończy się po nowym końcu, a historia pokazuje krok wstecz.

**D. Usuwanie zapytania (tylko tj).** „Delete inquiry” na dole karty. Trzeba wpisać imię klienta. Znika na stałe razem z rozmową, plikami i zaimportowaną rozmową klienta (Bot settings, Import), z której korzysta AI. Przy opłaconym zapytaniu przycisku nie ma, a w jego miejscu jest powód.

**E. Po wyjeździe.** W „Opiece”, przy kontakcie po wyjeździe, jest gotowa wiadomość z podziękowaniem i linkiem do naszego profilu na Trustpilot. Otwiera się w polu odpowiedzi, poprawiasz i wysyłasz sam. Wysłanie samo odhacza kontakt po wyjeździe, z kim i kiedy. Na karcie widać „Review link sent” z datą. Własnego formularza opinii już nie wysyłamy; linki wysłane wcześniej dalej działają.

**F. Problem na wyjeździe.** Na karcie wyjazdu jest „Add problem”: co się stało, a później jak się skończyło i „Resolved”. Ten sam problem widać na karcie przewodnika.

## Zakres
- [x] Odczyt bieżącego stanu: pliki z kontekstu, stan po FA-A.36, FA-A.37 i FA-M.24, logi pominiętych kopii maili, prod przez SELECT.
- [x] Migracja: zmiana potwierdzonych dat z zapisem starych i powrotem z Completed do Paid, problemy z wyjazdów, ślad wysłania linku do opinii, usunięcie zapytania; każda zmiana ze zdarzeniem w tej samej transakcji, a usunięcie z wpisem w `audit_log`, bo zdarzenia znikają z zapytaniem.
- [x] Osobny PR z migracją: migracja, wygenerowane typy, test dostępu.
- [x] A: dopasowanie kopii po wątku, potem po adresacie (najpierw klient, potem przewodnik z dokładnie jednym otwartym klientem); wiadomość ma datę wysłania maila; mail do przewodnika nie zeruje ciszy, nie zmienia fazy i nie uruchamia agenta; nieprzypisana kopia zostawia w logu tylko id i powód; webhook odrzuca każde wywołanie bez ważnego podpisu; adres jest sprawdzany przed szukaniem klienta.
- [x] B: wysyłka własnego tekstu mailem i SMS-em tą samą drogą co szkic, z załącznikami z FA-A.35.
- [x] C: „Change dates”, pytanie o powiadomienie przewodnika, wysyłka przez mechanizm z FA-M.24.
- [x] D: usunięcie z `requireOwner()`; najpierw wyłączenie aktywnego linku do zaliczki w Stripe, potem pliki i wiersze; wpis w `audit_log` bez danych klienta.
- [x] E: treść wiadomości do poprawiania w Emails, jeśli obecny mechanizm szablonów to udźwignie; usunięcie generatora linku do własnego formularza ze starego panelu.
- [x] F: problemy na karcie klienta i przewodnika; zdarzenia `incident.opened` i `incident.resolved` z katalogu.
- [x] Zdarzenia dopisane do `types.ts` i `REBUILD_PLAN.md` Appendix C, zamknięte wiersze w `docs/deferred-tasks.md`.

## Gotowe, gdy
- [x] Test: kopia maila do klienta, kopia do przewodnika z jednym pasującym klientem i odpowiedź w istniejącym wątku, także przewodnika, lądują raz na właściwej karcie, jako wysłane przez nas, z datą wysłania; na kodzie z `main` ten sam test nie przechodzi dla przewodnika.
- [x] Red proof: kopia do nieznanego adresata oraz do przewodnika z kilkoma otwartymi klientami nie trafia na żadną kartę.
- [x] Test: mail do przewodnika nie rusza fazy ani licznika ciszy i nie uruchamia odpowiedzi agenta.
- [x] Test: wyjazd Completed z nowymi datami przed nami jest znów Paid, z krokiem w historii, a dzienne zadanie kończy go dopiero po nowym końcu; żadna inna droga nie prowadzi z Completed do Paid.
- [x] Red proof: webhook odrzuca wywołanie bez nagłówków podpisu, ze złym podpisem i ze starym znacznikiem czasu, bez wiersza w bazie; adres ze znakami `%` i `_` nie dopasowuje obcego klienta.
- [x] Test w przeglądarce: odpowiedź napisana ręcznie, bez „Generate draft”, wychodzi mailem i SMS-em i jest w rozmowie jako napisana przez człowieka.
- [x] Test w przeglądarce: zmiana dat → „Notify” wysyła jedno powiadomienie, „Not now” żadnego; historia ma stare i nowe daty; terminy w „Opiece” się przesunęły.
- [x] Red proof: dat nie da się zmienić z pominięciem funkcji ani przez konto przewodnika, a odhaczonych kontaktów nadal nie da się cofnąć.
- [x] Red proof: Krzychu (staff) nie usunie zapytania, opłaconego nie usunie nikt, a gdy Stripe nie wyłączy linku, nic nie zostaje usunięte.
- [x] Test: po usunięciu nie ma wierszy, plików, zaimportowanej rozmowy ani wpisów wyszukiwania klienta, dane innej osoby z tego samego eksportu są nietknięte, a wpis w `audit_log` nie zawiera jego danych.
- [x] Test w przeglądarce: gotowa wiadomość z linkiem do Trustpilot otwiera się w polu odpowiedzi i nic nie wychodzi bez „Send”; stary link do własnego formularza nadal się otwiera.
- [x] Test w przeglądarce: problem dodany na karcie klienta widać u przewodnika w panelu, a przewodnik w swojej aplikacji go nie widzi.
- [x] Odczyt proda po migracji wklejony w PR z kodem; komendy z „Weryfikacji” i CI zielone na obu PR.

## Poza zakresem
- Lista „Unassigned”, ręczne przypisywanie maili i stare niedopasowane maile na prodzie; strona starego panelu zostaje.
- Screeny i „New inquiry” → FA-A.37.
- Zbiorczy ekran problemów i opinii → FA-A.41. Wklejanie opinii z Trustpilot → FA-A.39.
- Wysyłanie wiadomości do przewodnika z karty (decyzja tj). Maile do przewodników tylko się pokazują.
- Oznaczanie zwrotu pieniędzy → FA-A.40.
- Odzyskiwanie kopii maili, które przepadły przed wdrożeniem.
- Usunięcie całego starego `/admin` i nowe AI.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj, osobno na poluzowanie reguły „potwierdzonych dat nie da się zmienić”. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- Przed zaostrzeniem podpisu w webhooku: potwierdzenie od tj, że sekret jest ustawiony na produkcji. Inaczej poczta przestanie wpadać.
- Usuwanie testujesz wyłącznie na lokalnej bazie.
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db diff --local   # diff pusty
```

## Decyzje techniczne
- 2026-12-25 · Mail do przewodnika przypina się sam tylko wtedy, gdy wskazuje na to wątek albo przewodnik ma dokładnie jednego otwartego klienta. W pozostałych przypadkach nie trafia na żadną kartę, bo zła karta jest gorsza niż brak maila.
- 2026-12-25 · Mail do przewodnika nie liczy się jako wiadomość do klienta: nie zeruje licznika ciszy, nie zmienia fazy i nie uruchamia agenta.
- 2026-12-25 · Podpis webhooka wchodzi do tego zadania, bo sfałszowane wywołanie mogłoby dopisać wiadomość do cudzej rozmowy.
- 2026-12-25 · `depends_on` FA-M.24, bo zmiana dat używa jego wysyłki powiadomień zamiast budować drugą.
- 2026-12-25 · Mail ze skrzynki i jego zdarzenie zapisuje jedna funkcja w bazie, a gdy zapis się nie uda, webhook odpowiada 500 i Resend ponawia. Odrzucone: dwa osobne zapisy, bo mail zostawałby bez zdarzenia.
- 2026-12-25 · Potwierdzone daty zmienia tylko funkcja `care_change_dates`, z pozwoleniem ważnym w tej jednej transakcji. Odrzucone: zdjęcie blokady z tabeli, bo wtedy każdy zapis mógłby ruszyć daty. Powrót Completed → Paid jest w tej samej funkcji, a mapa zwykłych przejść zostaje bez zmian.
- 2026-12-25 · Kolejność usuwania: link i otwarte strony płatności w Stripe, potem wiersze, na końcu pliki; pliki, których magazyn nie oddał, dobiera nocne zadanie po samych id z `audit_log`. Odrzucone: pliki przed wierszami, bo wpłata w trakcie usuwania zostawiłaby opłacone zapytanie bez plików.
- 2026-12-25 · Tekst po wyjeździe to nowy klucz w `email_templates`, edytowany w „Emails” (sama treść i podpis). Odrzucone: tekst w kodzie, bo każda poprawka wymagałaby wdrożenia.
- 2026-12-25 · Wiadomość pisana ręcznie dostaje id w przeglądarce i idzie tą samą drogą co szkic, więc dwa kliknięcia wysyłają jedną. Odrzucone: porównywanie treści po stronie serwera, bo blokowałoby świadome powtórzenie.
- 2026-12-25 · Wyczyszczenie pola odpina szkic AI; następny tekst liczy się jako napisany przez człowieka.
- 2026-12-26 · Wątek wskazuje zapytanie, a odbiorcy (`To` i `Cc`) mówią, do kogo był mail. Odrzucone: samo `To`, bo mail do przewodnika z klientem w kopii wyglądałby jak ukryty przed klientem.
- 2026-12-26 · Mail z wątku klienta do dwóch znanych przewodników naraz nie trafia na żadną kartę, bo nie wiadomo, pod którym go podpisać. Odrzucone: strona klienta, bo zerowałaby ciszę bez maila do niego.
- 2026-12-26 · Nieudany odczyt (Resend, dopasowanie po wątku, po adresie, po przewodniku) kończy się 500 tak samo jak nieudany zapis. `fetchReceivedEmail()` dalej zwraca null i decyduje webhook, bo odpowiedź z karty musi wyjść także wtedy, gdy Resend nie ma już starego maila.
- 2026-12-26 · „Notify” idzie trasą i wysyłką z FA-M.24: trasa dostaje temat (`offer` albo `dates`), a reguła „czy można powiadomić” jest wspólna (`readGuideNotice`), z warunkiem potwierdzonej oferty tylko dla oferty. Odrzucone: druga trasa i druga reguła, bo rozjechałyby się.
- 2026-12-26 · Powiadomienie o datach ma własne zdarzenie `guide.dates_push_sent`. Odrzucone: wspólne z ofertą, bo „Last notified” przy ofercie pokazywałoby powiadomienie o datach.
- 2026-12-26 · Bez przypisanego przewodnika panel nie pyta, bo nie ma kogo powiadomić. Gdy przewodnik jest, ale jeszcze nie widzi klienta (brak kwoty), w miejscu „Notify” stoi powód z FA-M.24. Odrzucone: pytanie bez adresata.
- 2026-12-26 · Gdy push nie wyszedł, pytanie zostaje z błędem i można kliknąć jeszcze raz. Odrzucone: zamknięcie pytania, bo wyglądałoby jak wysłane.

## Notatki z realizacji
- 2026-12-25, tj: bez listy „Unassigned”; pewne dopasowania dołączają same jako nasze, reszta przepada jak dziś.
- 2026-12-25, tj: zaimportowana rozmowa klienta jest usuwana razem z zapytaniem.
- 2026-12-25, tj: link prowadzi do naszego profilu na Trustpilot, https://www.trustpilot.com/review/fjordanglers.com.
- 2026-12-25, tj: wyjazd Completed z nowymi datami przed nami wraca do Paid.
- 2026-12-25, tj: wysłanie gotowej wiadomości odhacza kontakt po wyjeździe.
- 2026-12-25, tj: gotowa wiadomość wysłana bez linku do Trustpilot → kontakt odhaczony, na karcie bez „Review link sent”.
- 2026-12-25, tj: klient z kilkoma zapytaniami → zaimportowana rozmowa zostaje i przechodzi na jego inne zapytanie; znika z ostatnim.
- 2026-12-25, tj: grupa kilku osób podpięta do klienta → znikają tylko wiadomości podpisane jego imieniem z zapytania, reszta grupy zostaje bez osoby; gdy imię się nie zgadza, panel o tym mówi.
- 2026-12-25, tj: `RESEND_INBOUND_SECRET` jest ustawiony na produkcji i zgodny z Resend (potwierdzone przez tj, nie sprawdzane przez agenta).
- 2026-12-25, tj: zgoda na migrację z PR #349 na produkcję; tj sam merguje i uruchamia `deploy-db.yml`.
- 2026-12-25, tj: zgoda na poluzowanie blokady „potwierdzonych dat nie da się zmienić”: zmiana tylko przez przycisk w panelu, ze śladem w historii.
- 2026-12-26, tj: podgląd obejrzany; karta, „Change dates”, „Delete inquiry”, wiadomość po wyjeździe i problemy na karcie przewodnika zostają bez zmian. Bramka „podgląd” zaliczona dla tych ekranów.
- 2026-12-26, tj: link do Trustpilot otwiera nasz profil, adres zostaje.
- 2026-12-26, tj: gotowa wiadomość jest zawsze podpisana „Tymon”, także gdy wysyła Krzychu.
- 2026-12-26, tj: FA-A.38 wychodzi w całości, po FA-M.24, z „Notify” i „Not now”; bez dzielenia.
- 2026-12-26, tj: trzy poprawki z review 1 przyjęte (`0427e6d7`, `97d538e3`), razem z wyborami: `Cc` liczy się jako odbiorca, dwóch przewodników w wątku klienta → na żadnej karcie, dwóch przewodników w wątku przewodnika → zostaje przy przewodniku z wątku. Udowodnione 11 z 13 kryteriów; zadanie otwarte.
- 2026-12-26, tj (review 2): #349 na produkcji, FA-M.24 na `main`; budowa „Notify” i „Not now” na wysyłce z FA-M.24.
- 2026-12-26, tj: odebrane, PR #349 i #351. Udowodnione 13 z 13 kryteriów; CI zielone, testy w przeglądarce lokalnie, odczyt produkcji w komentarzu do #351. Niesprawdzone na żywo: zamykanie stron płatności w Stripe i prawdziwe powiadomienie na telefonie, wiersze w `docs/deferred-tasks.md`.
