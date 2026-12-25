---
id: FA-A.38
title: Obsługa klienta na karcie — maile ze skrzynki, pisanie bez AI, zmiana dat, usuwanie, Trustpilot po wyjeździe, problemy z wyjazdów
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.38-client-handling (code) · db/fa-a.38-client-handling (migration)
pr:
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

**A. Maile pisane ze skrzynki.** Dziś kopia, której system nie rozpozna, znika bez śladu.
- Mail do klienta trafia do jego rozmowy. Mail do przewodnika trafia do rozmowy klienta, którego dotyczy, z widocznym „To guide: <imię>”.
- Gdy nie wiadomo, do kogo należy, mail trafia na krótką listę „Unassigned” w Inquiries: do kogo, temat, data. Można wskazać klienta albo usunąć pozycję. Przypisany mail wchodzi do rozmowy ze swoją datą.
- Są tam także maile klientów, których system nie rozpoznał. Newsletterów i powiadomień z automatów tam nie ma.

**B. Pisanie bez AI.** Pole odpowiedzi jest od razu otwarte: piszesz i wysyłasz. „Generate draft” zostaje obok jako pomoc. Gdy coś już napisałeś, panel pyta, zanim zastąpi tekst szkicem.

**C. Zmiana potwierdzonych dat.** Przy datach jest „Change dates”. Po zapisaniu panel pyta: „Notify the guide about the new dates?” z „Notify” i „Not now”. Historia pokazuje stare daty, nowe, kto i kiedy zmienił. Przypomnienia w „Opiece” liczą się od nowych dat.

**D. Usuwanie zapytania (tylko tj).** „Delete inquiry” na dole karty. Trzeba wpisać imię klienta. Znika na stałe razem z rozmową i plikami. Przy opłaconym zapytaniu przycisku nie ma, a w jego miejscu jest powód.

**E. Po wyjeździe.** W „Opiece”, przy kontakcie po wyjeździe, jest gotowa wiadomość z podziękowaniem i linkiem do Trustpilot. Otwiera się w polu odpowiedzi, poprawiasz i wysyłasz sam. Na karcie widać „Review link sent” z datą. Własnego formularza opinii już nie wysyłamy; linki wysłane wcześniej dalej działają.

**F. Problem na wyjeździe.** Na karcie wyjazdu jest „Add problem”: co się stało, a później jak się skończyło i „Resolved”. Ten sam problem widać na karcie przewodnika.

## Zakres
- [ ] Odczyt bieżącego stanu: pliki z kontekstu, stan po FA-A.36, FA-A.37 i FA-M.24, logi pominiętych kopii maili, prod przez SELECT.
- [ ] Migracja: kierunek i adresat wiadomości nieprzypisanej, zmiana potwierdzonych dat z zapisem starych, problemy z wyjazdów, ślad wysłania linku do opinii, usunięcie zapytania; każda zmiana z jednym zdarzeniem w tej samej transakcji.
- [ ] Osobny PR z migracją: migracja, wygenerowane typy, test dostępu.
- [ ] A: dopasowanie kopii maili do klienta i do przewodnika, zapis nierozpoznanych, filtr automatów, lista „Unassigned”; przypisanie zapisuje `message.sent` albo `message.received`; webhook odrzuca każde wywołanie bez ważnego podpisu; adres jest sprawdzany przed szukaniem klienta.
- [ ] B: wysyłka własnego tekstu mailem i SMS-em tą samą drogą co szkic, z załącznikami z FA-A.35.
- [ ] C: „Change dates”, pytanie o powiadomienie przewodnika, wysyłka przez mechanizm z FA-M.24.
- [ ] D: usunięcie z `requireOwner()`; najpierw wyłączenie aktywnego linku do zaliczki w Stripe, potem pliki i wiersze; wpis w `audit_log` bez danych klienta.
- [ ] E: treść wiadomości do poprawiania w Emails, jeśli obecny mechanizm szablonów to udźwignie; usunięcie generatora linku do własnego formularza ze starego panelu.
- [ ] F: problemy na karcie klienta i przewodnika; zdarzenia `incident.opened` i `incident.resolved` z katalogu.
- [ ] Zdarzenia dopisane do `types.ts` i `REBUILD_PLAN.md` Appendix C, zamknięte wiersze w `docs/deferred-tasks.md`.

## Gotowe, gdy
- [ ] Test: kopia maila do klienta, kopia do przewodnika z jednym pasującym klientem i odpowiedź w istniejącym wątku lądują na właściwej karcie z właściwą datą.
- [ ] Red proof: kopia do nieznanego adresata oraz do przewodnika z kilkoma klientami nie znika i nie trafia na żadną kartę, tylko na listę; na kodzie z `main` ten sam test nie przechodzi.
- [ ] Red proof: webhook odrzuca wywołanie bez nagłówków podpisu i ze złym podpisem, bez wiersza w bazie; adres ze znakami `%` i `_` nie dopasowuje obcego klienta.
- [ ] Test w przeglądarce: odpowiedź napisana ręcznie, bez „Generate draft”, wychodzi mailem i SMS-em i jest w rozmowie jako napisana przez człowieka.
- [ ] Test w przeglądarce: zmiana dat → „Notify” wysyła jedno powiadomienie, „Not now” żadnego; historia ma stare i nowe daty; terminy w „Opiece” się przesunęły.
- [ ] Red proof: dat nie da się zmienić z pominięciem funkcji ani przez konto przewodnika, a odhaczonych kontaktów nadal nie da się cofnąć.
- [ ] Red proof: Krzychu (staff) nie usunie zapytania, opłaconego nie usunie nikt, a gdy Stripe nie wyłączy linku, nic nie zostaje usunięte.
- [ ] Test: po usunięciu nie ma wierszy ani plików klienta, a wpis w `audit_log` nie zawiera jego danych.
- [ ] Test w przeglądarce: gotowa wiadomość z linkiem do Trustpilot otwiera się w polu odpowiedzi i nic nie wychodzi bez „Send”; stary link do własnego formularza nadal się otwiera.
- [ ] Test w przeglądarce: problem dodany na karcie klienta widać u przewodnika w panelu, a przewodnik w swojej aplikacji go nie widzi.
- [ ] Odczyt proda po migracji wklejony w PR z kodem; komendy z „Weryfikacji” i CI zielone na obu PR.

## Poza zakresem
- Screeny i „New inquiry” → FA-A.37.
- Zbiorczy ekran problemów i opinii → FA-A.41. Wklejanie opinii z Trustpilot → FA-A.39.
- Wysyłanie wiadomości do przewodnika z karty (decyzja tj). Maile do przewodników tylko się pokazują.
- Oznaczanie zwrotu pieniędzy → FA-A.40.
- Odzyskiwanie kopii maili, które przepadły przed wdrożeniem.
- Usunięcie całego starego `/admin` i nowe AI.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- **Przed startem części E:** tj podaje adres profilu FjordAnglers na Trustpilot. W repo go nie ma; nie zgaduj.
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
- 2026-12-25 · Mail do przewodnika przypina się sam tylko wtedy, gdy wskazuje na to wątek albo przewodnik ma dokładnie jednego otwartego klienta. W pozostałych przypadkach idzie na listę, bo zła karta jest gorsza niż jedno kliknięcie.
- 2026-12-25 · Listę „Unassigned” widzi tylko tj: mogą tam trafić prywatne albo księgowe maile z jego skrzynki. Do potwierdzenia przy podglądzie.
- 2026-12-25 · Mail do przewodnika nie liczy się jako wiadomość do klienta: nie zeruje licznika ciszy, nie zmienia fazy i nie uruchamia agenta.
- 2026-12-25 · Podpis webhooka wchodzi do tego zadania, bo od teraz także nierozpoznany mail zostawia ślad w bazie.
- 2026-12-25 · `depends_on` FA-M.24, bo zmiana dat używa jego wysyłki powiadomień zamiast budować drugą.

## Notatki z realizacji

