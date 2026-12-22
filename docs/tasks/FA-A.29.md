---
id: FA-A.29
title: Opieka po zaliczce — potwierdzenie zaopiekowania, przypomnienia przed i po wyjeździe
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.29-post-deposit-care (code) · feat/fa-a.29-post-deposit-care-db (migration)
pr: [303, 305]
depends_on: [FA-A.23]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.29 — Opieka po zaliczce

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- FA-A.20 (Paid, Completed, ptaszek przekazania), FA-A.25 (mechanizm przypomnień)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Żaden opłacony wyjazd nie zostaje bez opieki: admin potwierdza, że deal jest zaopiekowany, a system przypomina o kontakcie ok. 30 dni przed wyjazdem (logistyka, sprzęt), tydzień przed (potwierdzenie) i po wyjeździe (opinia, zgoda na zdjęcia). Po dacie wyjazdu faza przechodzi na Completed sama. Dział należy do Krzycha.

## Jak to ma wyglądać
Zatwierdzone przez tj 2026-12-21:
- Kto: Krzychu (staff), raz dziennie.
- Menu: nowa pozycja „Opieka” w nowym panelu, widoczna dla staff.
- Na górze strony „Na dziś (N)”: jeden wiersz na każdy należny kontakt — klient, przewodnik, daty wyjazdu i rodzaj kontaktu:
  - „Potwierdź daty wyjazdu”: dwa pola daty (początek, koniec) wypełnione datami klienta (początek = najwcześniejsza data ISO w `requested_dates`, koniec = najpóźniejsza; jedna — obie takie same; brak — puste) i przycisk „Potwierdź”. Zapisuje kto i kiedy; wiersz znika.
  - „Potwierdź zaopiekowanie”
  - „30 dni przed: logistyka, sprzęt”
  - „7 dni przed: potwierdzenie”
  - „Po wyjeździe: opinia, zgoda na zdjęcia”
  - Każdy wiersz kontaktu ma przycisk „Zrobione”, który zapisuje kto i kiedy; wiersz znika.
- Niżej: wszystkie opłacone wyjazdy po dacie wyjazdu, każdy z czterema ptaszkami (zaopiekowane, 30 dni, 7 dni, po wyjeździe) z inicjałami i datą przy zaznaczonych. Klik w wiersz otwiera kartę zapytania.
- Stany: pusta sekcja „Na dziś” pokazuje „Nic na dziś”. Kto nie jest staff, nie ma dostępu, jak do innych stron.
- Kiedy należne:
  - „Potwierdź daty wyjazdu” i „Potwierdź zaopiekowanie” — od razu po opłaceniu.
  - „30 dni” od 30 dni przed potwierdzonym początkiem; „7 dni” od 7 dni przed nim; „Po wyjeździe” od dnia po potwierdzonym końcu.
  - Przypomnienia 30/7/po wyjeździe i automatyczne Completed działają dopiero po potwierdzeniu dat przez człowieka; samo wypełnienie nigdy ich nie uruchamia.
  - Należny kontakt zostaje w „Na dziś”, dopóki ktoś go nie odhaczy (zaległe nie wygasają).
  - Wyjazd opłacony mniej niż 30 dni przed początkiem pokazuje „30 dni” od razu.
- Istniejące dane: pierwszego dnia wszystkie 32 opłacone wyjazdy pokazują każdy należny kontakt, w tym „Potwierdź zaopiekowanie” i „Potwierdź daty wyjazdu” dla każdego. Nic nie jest zaznaczane hurtem.
- Wyjazd Completed zostaje na stronie, dopóki „po wyjeździe” nie jest odhaczone.
- Odhaczenia nie da się cofnąć. „Zaopiekowane” to nie ptaszek przekazania z FA-A.20 (`handed_over_at`); są osobne.
- Poza tym: automatyczne wiadomości do klienta, paczka powitalna, zmiana dat po potwierdzeniu.

## Zakres
- [ ] Pola/zdarzenia dla czterech punktów kontaktu z osobą i czasem.
- [ ] Przypomnienia na dziś liczone z daty wyjazdu.
- [ ] Cron: Paid z datą wyjazdu w przeszłości → Completed przez `transition()`.
- [ ] Dostęp `requireStaff()`.

## Gotowe, gdy
- [ ] Test: wyjazd za 30 dni pojawia się w „Na dziś”; po zaznaczeniu znika, zdarzenie z osobą.
- [ ] Red proof: cron nie zmienia zapytań bez daty wyjazdu.
- [ ] Typecheck/lint/test/build zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- Automatyczne wiadomości do klienta. Paczka powitalna.

## Bramki STOP
- Brak zatwierdzonego przez tj obrazu ekranu → nie startuj.
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod decyduje tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-21 · jedna tabela `inquiry_care` (wiersz na zapytanie: potwierdzone daty + cztery ptaszki, każde z kto/kiedy) · prosto czytać na stronie i w cronie, CHECK pilnuje „całości” par · odrzucone: kolumny w `inquiries` (tabela już szeroka, FA-A.24 ją zmienia) i stan liczony wyłącznie ze zdarzeń (każde czytanie strony przechodziłoby log)
- 2026-12-21 · zmiana i jej zdarzenie w jednej transakcji przez funkcje SQL `care_confirm_dates` / `care_mark_done` (SECURITY INVOKER, EXECUTE tylko service_role), jak `offer_card_*` z FA-A.26 · CLAUDE.md reguła 5 dosłownie · odrzucone: compare-and-set + cofanie w TS (wzór `handover.ts`), bo nie jest jedną transakcją
- 2026-12-21 · baza sama odrzuca kontakt jeszcze nienależny (czas Europe/Warsaw), drugi ptaszek (FA409) i każdą zmianę ustawionej wartości (trigger `inquiry_care_set_once`) · „odhaczenia nie da się cofnąć” i „bez zmiany dat” pilnowane w bazie, nie tylko w UI · odrzucone: pilnowanie wyłącznie w kodzie
- 2026-12-21 · 20 zapytań Completed z dnia migracji dostaje `predates_care = true` · decyzja tj „zostawić je poza stroną” jako dana, nie stała w kodzie z datą wdrożenia · odrzucone: próg daty w kodzie (zależny od chwili wdrożenia)
- 2026-12-21 · „Potwierdź daty wyjazdu” należy się każdemu wyjazdowi na stronie bez dat, także Completed ręcznie po wdrożeniu · inaczej taki wyjazd nigdy nie dostałby „po wyjeździe” i wisiałby na stronie · odrzucone: tylko Paid (wiersz bez wyjścia)
- 2026-12-21 · cron `/api/cron/trip-completed` codziennie o 03:30 UTC (04:30/05:30 w Warszawie), w `apps/web` jak inquiry-ai · przed porannym przeglądem Krzycha · odrzucone: częściej (data zmienia się raz na dobę)
- 2026-12-21 · adres strony `/care`, w menu „Opieka” zaraz po Inquiries, ikona `HeartHandshake` (lucide, jak reszta menu) · adresy panelu są po angielsku; ikona wymagana przez menu · odrzucone: `/opieka`
- 2026-12-21 · pusta lista wyjazdów: „No paid trips.”, wyjazd bez przewodnika: „no guide”, daty niepotwierdzone w liście: „(client, not confirmed)” · teksty pomocnicze panelu po angielsku jak na innych ekranach; obraz ekranu tego nie określał

## Notatki z realizacji
- 2026-11-24, tj: dwa kontakty przed wyjazdem (~30 dni i tydzień), opinia i zgoda na zdjęcia, automatyczne Completed po dacie.
- 2026-12-16, tj: zamiast liczb — przypomnienia i potwierdzenie, że deal jest zaopiekowany.
- 2026-12-21, tj: data wyjazdu = daty klienta (`requested_dates`) jako podpowiedź, potwierdzona przez człowieka; w bazie nie ma uporządkowanej daty wyjazdu (`offer_options.date_from` puste dla każdego opłaconego, `confirmed_date` to wolny tekst).
- 2026-12-21, tj: wyjazd liczy się jako odbyty od dnia po potwierdzonym końcu — wtedy cron przenosi Paid → Completed i należy się „Po wyjeździe”.
- 2026-12-21, tj: dla istniejących wyjazdów pokazujemy wszystkie zaległe kontakty; nic nie jest odhaczane hurtem.
- 2026-12-21, tj: potwierdzenie dat to wiersz w „Na dziś”.
- 2026-12-21, tj (AskUserQuestion): 20 wyjazdów, które były już Completed przed tą funkcją (bez potwierdzonych dat), nie pojawia się na stronie „Opieka”; pojawiają się opłacone i każdy, który zostanie Completed od teraz.
- 2026-12-21, tj (AskUserQuestion): na liście wszystkich wyjazdów te bez potwierdzonych dat są na górze, potem potwierdzone po dacie.
- 2026-12-21, tj (review #303/#305): dodatkowa reguła zostaje — wyjazd przeniesiony ręcznie na Completed przed potwierdzeniem dat zostaje na „Opiece” z „Potwierdź daty wyjazdu”, żeby mógł jeszcze dostać „Po wyjeździe”.
- 2026-12-21, tj (review #303/#305): nagłówek „Na dziś” zostaje w kroju tekstu; plik Fraunces z latin-ext zostaje w deferred na restyl panelu.
- 2026-12-21, tj (review #303/#305): podgląd na żywo /care obejrzany, bez uwag; wygląd zaakceptowany.
- 2026-12-21, tj: odbiór — #303 (migracja) zmergowana, deploy-db.yml 50827370559 na b83a9d10 (migrate-prod ok); odczyt prod: migracja 20261221120000, RLS + polityka tylko service_role, 20 wierszy predates_care, EXECUTE funkcji tylko service_role; #305 CI zielone na b835d0a1; podgląd /care obejrzany bez uwag; wszystkie kryteria udowodnione.
