---
id: FA-A.21
title: AI ustawia fazę i pisze podsumowanie przy każdej zmianie, z zapisem pod lejek
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.21-ai-phase-summary
pr: 278, 279
depends_on: [FA-A.20, FA-A.06]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 7
owner: tj
---

# FA-A.21 — AI ustawia fazę i pisze podsumowanie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core` po FA-A.06: `ai/*` (`inquiry-agent`, `extract-trip`, `brief`), `inquiries/brief*.ts`
- FA-A.20 — fazy i `transition()`
- `docs/REBUILD_PLAN.md` §7 — katalog metryk (co lejek musi umieć policzyć)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
tj nie klika statusów. Po każdej nowej wiadomości AI czyta wątek, ustawia fazę przez `transition()` i aktualizuje jedno podsumowanie zapytania. To samo AI zapisuje dane, z których FA-A.28 policzy lejek.

## Jak to ma wyglądać
Bez nowego ekranu. Podsumowanie i linijkę „AI zmieniło fazę: z, na, powód” pokażą FA-A.22 i FA-A.23. Po włączeniu zmienione fazy widać w starym panelu.

**Kiedy działa:** po każdej wiadomości, która przychodzi lub wychodzi, i po nowym zapytaniu z formularza (formularz liczy się jako pierwsza wiadomość). Niewysłany szkic nic nie zmienia. Gdy AI zawiedzie, wiadomość i tak jest zapisana, a faza i poprzednie podsumowanie zostają.

**Podsumowanie:** po polsku, dwie części: jedno krótkie zdanie na listę, np. „Chce 2 dni z łodzi w lutym, czeka na cenę”, i kilka punktów na kartę: co ustalone, czego brakuje, następny krok.

**Co AI może zrobić z fazą:**

| Faza | Czy AI może ją ustawić |
|---|---|
| New | Nigdy. New → Collecting info zostaje jak dziś, przy pierwszej odpowiedzi klienta |
| Collecting info | Tak, także przy wznowieniu z Lost |
| Waiting guide | Tylko z tego, co widać w systemie: napisaliśmy klientowi, że sprawdzamy u przewodnika, napisaliśmy do przewodnika albo z panelu wyszło zapytanie do przewodnika. Sam komplet danych od klienta nie wystarcza |
| Offer presented | Tylko gdy do klienta naprawdę wyszła konkretna oferta z ceną. Cena od przewodnika nie wystarcza |
| Awaiting payment | Nigdy. Ustawia ją tylko utworzenie linku do zapłaty |
| Paid, Completed | Nigdy |
| Lost | Tak, z powodem, gdy klient rezygnuje. Milczenie to nie rezygnacja |
| Cancelled | Nigdy. Rezygnacja to zawsze Lost |
| Postponed | Tak, gdy klient mówi, kiedy wróci. Podał tylko miesiąc → pierwszy dzień tego miesiąca. Bez użytecznej daty → faza zostaje, a podsumowanie to mówi |

**Przypadki szczególne:**
- Klient rezygnuje po wpłacie: faza zostaje Paid, podsumowanie mówi, że klient rezygnuje po depozycie; zamyka człowiek.
- Completed i Cancelled: AI nigdy nie zmienia fazy.
- Postponed: AI nie zmienia fazy ani daty, tylko odświeża podsumowanie. Oznaczenie „klient napisał” działa jak dziś.
- Lost, a klient pisze, że jednak chce jechać: AI wznawia do Collecting info. Nasza własna wiadomość nigdy nie wznawia.
- Awaiting payment z aktywnym linkiem, a klient rezygnuje, odkłada albo chce zmian: AI zmienia fazę, link zostaje aktywny. Wpłata po tym zostanie zapisana, ale faza nie przejdzie na Paid (tj o tym wie).
- Ręczna zmiana fazy wygrywa: AI może ją zmienić dopiero po nowszej wiadomości.

**Po włączeniu:** AI przechodzi raz przez wszystkie otwarte zapytania (New, Collecting info, Waiting guide, Offer presented, Awaiting payment), pisze podsumowania i ustawia fazy według tych samych zasad, także zasady o ręcznej zmianie.

## Zakres
- [x] Migracja: miejsce na podsumowanie z regułami dostępu (PR 1).
- [x] Po każdej wiadomości i nowym formularzu jedno wywołanie Claude z wątkiem → propozycja fazy z powodem i dowodem, podsumowanie, dane o wyjeździe. Kod, nie model, pilnuje tabeli.
- [x] Zmiana fazy wyłącznie przez `transition()`, aktor `agent`, powód w zdarzeniu.
- [x] Zapytanie wysłane do przewodnika z panelu → Waiting guide, bez modelu.
- [x] Ręczna zmiana ma pierwszeństwo; starszy wynik nie nadpisuje nowszego.
- [x] Dane pod lejek w każdym `status.changed`: lokalizacja, liczba osób, długość, wartość z zamrożonym kursem, jeśli znane.
- [x] Osobny przełącznik `AI_PHASE_ENABLED`, domyślnie wyłączony; jednorazowe przejście po otwartych zapytaniach rusza samo.
- [x] 20 wymyślonych rozmów sprawdzonych prawdziwym modelem, tabela obejrzana przez tj.

## Gotowe, gdy
- [x] Red proof: AI zwraca Paid, Completed, Cancelled, Awaiting payment albo New → odrzucone, brak zmiany i zdarzenia.
- [x] Atrapa modelu: cena od przewodnika, szkic i nieudana wiadomość do klienta nie dają Offer presented.
- [x] Po ręcznej zmianie kolejny przebieg bez nowej wiadomości nic nie zmienia; po nowej może.
- [x] Każdy przypadek szczególny ma test.
- [x] „Wrócę w marcu” → Postponed z pierwszym dniem najbliższego marca; bez daty faza zostaje.
- [x] Model rzuca błąd, nie odpowiada albo zwraca śmieci → wiadomość zapisana, webhook 200, stara faza i podsumowanie.
- [x] Starszy wynik po nowszym przepada; ponowne dostarczenie nie daje drugiej zmiany.
- [x] Każda ścieżka zapisu wiadomości = jeden przebieg; przełącznik wyłączony = 0 wywołań.
- [x] Red proof: przewodnik, wędkarz i anonim nie przeczytają podsumowania.
- [x] Zmiana fazy przez człowieka, AI i webhook Stripe zapisuje znane dane lejka i udaje się także bez nich.
- [x] Jednorazowe przejście: podsumowania wszystkich otwartych, szacunek dla ręcznych zmian, drugi raz nic.
- [x] Zapytanie → oferta → depozyt kończy się w Paid przy przełączniku włączonym i wyłączonym.
- [x] Tabela 20 rozmów obejrzana przez tj.
- [x] Typecheck, lint, test, build, knip, `db reset`, `db diff` i CI zielone na obu PR.

## Poza zakresem
Pisanie i wysyłanie wiadomości oraz zasady bota (FA-A.24); lista i karta (FA-A.22/A.23); przypomnienia i powrót odłożonych (FA-A.25); szkice ofert (FA-A.26); Numbers (FA-A.28); import rozmów z telefonów (FA-A.13); wznawianie Cancelled; zmiana tego, co się dzieje, gdy klient płaci po zmianie fazy.

## Bramki STOP
- Migracja na produkcję (PR 1): po wyraźnej zgodzie tj.
- Po przebiegu 20 rozmów: tabela dla tj, czekamy na uwagi.
- Włączenie na produkcji: tj zmienia `AI_PHASE_ENABLED` sam; w obu PR i po merge'u wyłączone.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
supabase db reset && supabase db diff --local
grep -rnE "\.update\(\{ ?status" apps/web/src packages/core/src packages/db/src
```

## Decyzje techniczne
- 2026-12-19 · Przebiegi numeruje baza (`inquiry_ai_begin`); podsumowanie zapisuje się tylko nad niższym numerem, faza tylko gdy nie zaczął się późniejszy przebieg · starszy wynik nigdy nie nadpisze nowszego · odrzucono: porównywanie czasów.
- 2026-12-19 · Decyzja o fazie liczona drugi raz na świeżym stanie tuż przed `transition()` (`expectedFrom`) · kliknięcie człowieka w trakcie pracy modelu wygrywa · odrzucono: ponowne wywołanie modelu.
- 2026-12-19 · Dowód musi być nowszy niż ostatnia ręczna zmiana, ostatnie zapytanie do przewodnika i wiadomość, która uzasadniła poprzednią zmianę AI · faza nie skacze tam i z powrotem na starych wiadomościach · odrzucono: pytanie modelu, czy coś jest nowe.
- 2026-12-19 · Model może nazwać każdą fazę, a zakazaną odrzuca kod · podsumowanie i tak się zapisuje · odrzucono: schemat bez zakazanych faz, który gubi całą odpowiedź.
- 2026-12-19 · Cenę bierzemy tylko, gdy kwota i waluta stoją dosłownie w naszej dostarczonej wiadomości · nic nie jest zgadywane ani przeliczane · odrzucono: zaufanie liczbie od modelu.
- 2026-12-19 · Wartość wyjazdu: zaakceptowana opcja → jedyna cena pokazanych ofert → jedyna cena szkiców → stara kwota oferty → cena z wiadomości; kilka różnych cen = nieznana · oferta w systemie jest pewniejsza niż tekst · odrzucono: średnia albo najwyższa cena.
- 2026-12-19 · Zapytanie do przewodnika z panelu zmienia fazę jako `system` · kliknięcie liczy już `guide.request_sent`, więc licznik czynności M11 nie rośnie podwójnie · odrzucono: aktor `admin`.
- 2026-12-19 · Zapis podsumowania nie ma własnego zdarzenia · to dane pochodne z własnym czasem zapisu · odrzucono: zdarzenie po każdej wiadomości.
- 2026-12-19 · Jednorazowe przejście robi cron co 10 minut, po 5 zapytań; ten sam cron nadrabia nieudane przebiegi, po trzech z rzędu czeka na nową wiadomość · nikt nie uruchamia skryptu na produkcji · odrzucono: skrypt ręczny.
- 2026-12-19 · Odmowa modelu liczy się jako nieudany przebieg · stary stan zostaje, a cron spróbuje ponownie · odrzucono: zapasowy model.
- 2026-12-19 · `AI_PHASE_ENABLED` jest czytane przez aplikację, a kod przebiegu ładuje się dopiero przy włączonym · wyłączone = zero wywołań i zero odczytów nowej tabeli · odrzucono: przełącznik w `@fa/core`.
- 2026-12-19 · Numer migracji 20261219170000 · 20261219160000 zajęła FA-A.30 · odrzucono: —.
- 2026-12-19 · Powrót do Collecting info z Waiting guide, Offer presented i Awaiting payment uzasadnia też nasza dostarczona wiadomość do klienta, o ile klient napisał po wejściu w fazę, a nasza wiadomość też jest z tej fazy; bez znanej daty wejścia odmowa · w rozmowie 2 model miał rację, a reguła odmówiła (`evidence_wrong_kind`) · odrzucono: zmiana samej instrukcji modelu.
- 2026-12-19 · Liczba osób z zakładki Brief liczy się jako poprawka człowieka tylko, gdy różni się od formularza · pole jest wypełnione z formularza i zapisuje się z każdym innym polem (na produkcji 36 z 41 zapisanych = formularz) · odrzucono: każda zapisana liczba.
- 2026-12-19 · Liczba dni nie ma pola poprawki (`confirmed_date` to dowolny tekst), więc kolejność to AI → formularz; `trip_length` liczymy z `trip_days` · oba pola zawsze się zgadzają · odrzucono: nowa kolumna.
- 2026-12-19 · Model podaje kraj i region osobno, do zdarzenia idzie sam kraj w pisowni formularza · „Norway” i „Norway, Gaula” to nie dwa kraje w lejku · odrzucono: tekst modelu wprost.
- 2026-12-19 · Oznaczenia wiadomości („m2”) usuwa z tekstów kod, poza instrukcją dla modelu; liczba przed nimi („40 m2”) to metry i zostaje · podsumowanie zapisuje się zawsze · odrzucono: odrzucenie odpowiedzi z oznaczeniem.

## Notatki z realizacji
- 2026-12-16, tj: AI robi całą pracę w tle (statusy, szkice); dane do lejka zapisuje AI.
- 2026-12-19, tj: szczegółowe zasady faz, przypadki szczególne i jednorazowe przejście jak w „Jak to ma wyglądać”; prompt zadania jest nowszy niż pierwotna treść tego pliku.
- 2026-12-19, tj: model Opus 5.5, szacunek ok. 30 USD miesięcznie.
- 2026-12-19, tj: gdy bot sam napisze klientowi, że sprawdzimy u przewodników, to też liczy się jako Waiting guide; bot milknie wtedy u tego klienta, bo odpowiada tylko w New i Collecting info.
- 2026-12-19, tj: drugi formularz tej samej osoby i zapytanie podejrzane o robota nie dostają podsumowania, dopóki nie dojdzie do nich wiadomość.
- 2026-12-19, tj: kod powstaje z atrapą modelu, klucz później; 20 rozmów czeka na klucz.
- 2026-12-19, tj: zgoda na migrację na produkcji (PR #278).
- 2026-12-19, tj, po 20 rozmowach (19 zgodnych): lejek, osoby i dni — najnowsze liczby od klienta wygrywają z formularzem; liczba poprawiona ręcznie wygrywa z obiema.
- 2026-12-19, tj: lejek, wartość — gdy klient zmienia wyjazd, a nowej ceny jeszcze nie ma, zostaje ostatnia cena, którą wysłaliśmy.
- 2026-12-19, tj: styl i długość podsumowań zostają.
- 2026-12-19, tj: lejek, kraj — najnowszy od klienta; wcześniejsze kroki zostają przy starym kraju, kraj w zapytaniu się nie zmienia.
- 2026-12-19: drugi przebieg prawdziwym modelem, 21 rozmów po trzy razy: 63 z 63 zgodne z fazą zapisaną przed przebiegiem, bez awarii technicznych i bez oznaczeń wiadomości w tekstach; tj obejrzał wyniki, bez uwag. Plik wyników pierwszego przebiegu został nadpisany.
- 2026-12-19: koszt z tego przebiegu: 252 378 tokenów wejścia i 30 185 wyjścia, ok. 2,6 centa za przebieg; przy ruchu z ostatnich 30 dni ok. 11 USD miesięcznie (wcześniejszy szacunek: 30 USD).
- 2026-12-20, odebrane przez tj. PR #278 i #279; wszystkie kryteria udowodnione, 63 z 63 rozmów w oczekiwanej fazie, tabela na produkcji sprawdzona zapytaniem tylko do odczytu, przełącznik nadal wyłączony.
