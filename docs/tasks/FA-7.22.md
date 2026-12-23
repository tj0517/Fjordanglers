---
id: FA-7.22
title: Newsletter w nowym panelu — mail składany z wpisów na blogu i własnych grafik, podgląd, test, wysyłka do potwierdzonych zapisów
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: db/fa-7.22-newsletter (PR 1, sama migracja), feat/fa-7.22-newsletter (PR 2)
pr: [324, 326]
depends_on: [FA-7.19, FA-7.20, FA-7.21, FA-A.32]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 26
owner: tj
---

# FA-7.22 — Newsletter w nowym panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/05-agent-operations.md` §3 i §9 — kolejność migracja → kod, tory
- `docs/02-data-model.md`, sekcja „Added in FA-7.20” — `newsletter_signups`: pisać wolno tylko do wierszy z `confirmed_at`
- `docs/tasks/FA-7.20.md`, `docs/tasks/FA-7.21.md` — skąd biorą się zapisy, decyzje tj o zgodzie i retencji
- `docs/deferred-tasks.md`, wiersz FA-7.20 „Confirmed sign-ups are not copied to Resend” — to zadanie go zamyka
- `packages/db/src/newsletter.ts`, `packages/db/src/shared/newsletter.ts` — zapisy i listy
- `apps/web/src/emails/_shared.tsx` — wygląd maili FA: kolory, `EmailLayout`, `MainButton`, blok z ziarnem
- `apps/web/src/app/api/email-preview/route.ts`, `apps/admin/src/lib/emails/site.ts`, `apps/admin/src/actions/emails.ts`, `apps/admin/src/components/emails/` — gotowy wzór: panel prosi stronę o podgląd i mail testowy (`PANEL_SITE_SECRET`)
- `apps/admin/src/lib/sections.ts`, `apps/admin/src/lib/panel-page.tsx` — menu i dostęp do ekranów
- `packages/db/src/blog-admin.ts`, `packages/db/src/queries.ts` (`getBlogPosts`) — wpisy
- `packages/db/src/guide-files-upload.ts`, `apps/admin/src/lib/upload-guide-photo.ts` — wzór wgrywania zdjęć z panelu
- `docs/design/iceland-2026-12/STYLE.md` §1–§3 — paleta, typografia, ramka 3D
- Wzór wyglądu: mail świąteczny wysłany 23 XII 2026, HTML do odczytu w Resend: broadcast `24f3380a-f328-49fb-a52a-ae3340e6257e`. Odczyt, bez ponownej wysyłki.
- Aktualna dokumentacja Resend (nie z pamięci): [create broadcast](https://resend.com/docs/api-reference/broadcasts/create-broadcast), [send broadcast](https://resend.com/docs/api-reference/broadcasts/send-broadcast), kontakty i segmenty

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu sam przygotowuje i wysyła newsletter z nowego panelu, bez tj, bez Claude'a i bez wchodzenia do Resend. Treść bierze z bloga, na którym i tak pojawia się nowy wpis mniej więcej co tydzień. Mail ma wyglądać tak dobrze jak świąteczny: duża grafika na górze z tytułem, bloki na ziarnie, prawdziwe logo. Dlatego panel sam składa grafikę ze zdjęcia i tytułu, a obok pozwala wgrać gotową grafikę albo GIF. Mail dostają tylko osoby z potwierdzonym zapisem, a wypisanie działa jednym kliknięciem i jest respektowane także w naszej bazie.

## Stan na start (odczyt kodu, prod i Resend, 23 XII 2026; odtwórz przed startem)
- `newsletter_signups` na prod: 4 potwierdzone wiersze (2 `news`, 2 `season_one_crew`, wszystkie z `/2027`) i 1 niepotwierdzony. To adresy tj i Krzycha. Zostają w tabeli (decyzja tj, 23 XII 2026), pomijamy je tylko w statystykach.
- Opublikowanych wpisów na blogu: 8, każdy ze zdjęciem i opisem. Jeden ma zdjęcie pod adresem względnym (`/hub/norway.jpg`).
- Na prod nie ma żadnego konta `staff`, jest jedno `admin`. Bez konta Krzychu nie wejdzie do panelu.
- Resend: plan mieści 3 segmenty i wszystkie 3 są zajęte. Pusty segment `General` ma od 23 XII nazwę „Newsletter” (id `402f3719-6b7c-449a-892f-94080365b311`) i jest przeznaczony dla tego zadania. Kontakty 202 z 1000. Kampanie (broadcasty) nie mają limitu liczby; zwykłe maile mają 100 dziennie.
- `news.fjordanglers.com` jest zweryfikowana w Resend, śledzenie otwarć i kliknięć wyłączone, odbiór poczty wyłączony.
- Webhook w Resend słucha tylko `email.received`. O wypisaniu nasza baza dziś się nie dowie.

## Jak to ma wyglądać
Zatwierdzone przez tj 23 XII 2026 („jest ok”).

1. Menu panelu dostaje sekcję „Newsletter” (dostęp: `admin` i `staff`). Na górze liczba osób, do których mail pójdzie, pod nią lista: szkice, zaplanowane, wysłane.
2. „New newsletter”: Krzychu wybiera wpis z bloga. Zdjęcie, tytuł, opis i link wskakują same. Każdy z tych tekstów może potem zmienić w mailu, bez zmiany wpisu.
3. Wpisuje temat, tekst podglądu w skrzynce i kilka zdań od siebie. Wybiera podpis.
4. Wybiera grafikę na górze i dokłada bloki. Podgląd obok pokazuje mail na komputerze i na telefonie.
5. „Send test to me” wysyła mail na adres zalogowanej osoby.
6. „Send” albo „Schedule” pokazuje potwierdzenie: temat, liczba odbiorców, data i godzina (czas polski). Dopiero drugi klik wysyła.
7. Wysłany mail zostaje na liście: kto wysłał, kiedy, do ilu osób, z podglądem. Można go skopiować jako nowy szkic.

```
Newsletter  ›  Iceland in May                                   [Send test to me]  [Send…]
┌ Treść ─────────────────────────────────┐ ┌ Podgląd      [Computer] [Phone] ─┐
│ Subject      [                       ] │ │ ┌──────────────────────────────┐ │
│ Inbox text   [                       ] │ │ │ logo              zdjęcie    │ │
│                                        │ │ │                   z ziarnem  │ │
│ Top graphic                            │ │ │ ICELAND                      │ │
│ (•) Photo + title  ( ) My own  ( ) None│ │ │ May is for big browns.       │ │
│ Photo [z wpisu / wgraj]  Title [     ] │ │ ├──────────────────────────────┤ │
│                                        │ │ │ Hi,                          │ │
│ ≡ Text                             [×] │ │ │ kilka zdań od Krzycha        │ │
│ ≡ Article: Fly Fishing in Icel…    [×] │ │ │ [ karta wpisu + przycisk ]   │ │
│ ≡ Dark block                       [×] │ │ │ ▓▓ blok na ziarnie ▓▓        │ │
│ [+ Add a block]                        │ │ │ Krzychu                      │ │
│ Signature  [Krzychu ▾]                 │ │ │ stopka, Unsubscribe          │ │
└────────────────────────────────────────┘ └──────────────────────────────────┘
```

**Grafika na górze, trzy opcje**
- **Photo + title:** zdjęcie z wpisu albo wgrane, plus nadtytuł i tytuł. Serwer składa z tego jeden obrazek w stylu maila świątecznego: zdjęcie w granatowej tonacji FA, ziarno, prawdziwe logo, tytuł we Fraunces. Tekst musi być wtopiony w obrazek, bo programy pocztowe nie radzą sobie z tekstem na zdjęciu. Tytuł trafia też do `alt`.
  - **Animation** (opcjonalnie, domyślnie „None”): Krzychu wybiera gotowy efekt, a panel robi z grafiki GIF. Propozycja zestawu: śnieg, deszcz, mgła nad wodą, błyski na wodzie, linka rysująca się w rzucie. Ostateczny zestaw tj wybiera przy makiecie.
- **My own:** gotowa grafika JPG, PNG albo GIF (np. przygotowana wcześniej z Claude'em). Panel jej nie przerabia, wymaga tylko opisu obrazka.
- **None:** samo logo nad treścią, jak w zwykłych mailach FA.

**Bloki** (dodawanie, usuwanie, zmiana kolejności)

| Blok | Pola |
|---|---|
| Text | nagłówek (opcjonalny), akapity, linki |
| Article | wpis z bloga: zdjęcie, tytuł, opis, przycisk |
| Picture | zdjęcie albo GIF, opis, podpis i link (opcjonalne) |
| Dark block | nadtytuł, duży tytuł, zdanie; tło z ziarnem |
| Numbers | 2–3 liczby z podpisami |
| Trip card | karta-bilet: tytuł, 2 kafelki (np. miejsce, termin), przycisk do strony |
| Button | tekst i adres |

**Stałe elementy, nie do usunięcia:** stopka na ziarnie z białym logo, zdanie dlaczego ktoś dostaje maila, link „Unsubscribe”, nazwa i adres firmy jak w `/terms`. Teksty stopki edytuje się w panelu, linku wypisania nie da się skasować.

**Nadawca:** `Tymon from FjordAnglers <tymon@news.fjordanglers.com>`, odpowiedzi na `trips@fjordanglers.com`, jak w mailu świątecznym do pytających. Podpis do wyboru: „Krzychu”, „Tymon”, „Tymon & Krzychu”.

## Zakres
**Faza 1 — obraz, bez kodu produkcyjnego**
- [x] Odczyt bieżącego stanu: kod z „Kontekstu”, na prod SELECT na `newsletter_signups` (liczby, bez adresów), role w `profiles`. Stan Resend bierz z tego pliku, agent nie ma tam dostępu. Różnice wobec „Stanu na start” w raporcie.
- [x] Makieta ekranu (lista, edytor, potwierdzenie wysyłki) i 3 przykładowe maile na prawdziwych wpisach: krótki z jednym wpisem, pełny z wszystkimi blokami, z własnym GIF-em. Komputer i telefon. Do tego każdy proponowany efekt animacji jako prawdziwy GIF na zdjęciu FA. **STOP: tj zatwierdza przed fazą 2.**

**Faza 2 — baza (PR 1)**
- [x] Tabela newsletterów: temat, tekst podglądu, treść (bloki, `jsonb`), podpis, status (`draft`, `scheduled`, `sending`, `sent`, `failed`), `scheduled_at`, `sent_at`, liczba odbiorców, id kampanii w Resend, zamrożony HTML i tekst tego, co wyszło, kto utworzył i kto wysłał. Wysłanego i zaplanowanego newslettera nie da się zmienić (constraint albo trigger).
- [x] Dostęp: `admin` i `staff` czytają, zapisuje tylko serwer po `requireStaff()`. Zmiana statusu zostawia ślad w `audit_log`.
- [x] Publiczny bucket na obrazki newslettera: JPG, PNG, GIF, WebP, do 5 MB. Wgrywanie tylko przez podpisany adres wydany po `requireStaff()`.
- [x] Edytowalne teksty stopki w istniejącym mechanizmie tekstów z panelu, z wartościami startowymi w migracji.

**Faza 3 — kod (PR 2)**
- [x] Szablon newslettera w `apps/web/src/emails/` na elementach z `_shared.tsx`. Bez kopiowania ich do nowego pliku. Każda treść z panelu jest renderowana jako tekst, nigdy jako HTML; linki tylko `https://`.
- [x] Składanie grafiki „Photo + title” po stronie serwera, wynik JPG 1200 px szerokości zapisany w buckecie. Fonty z repo, logo z `public/brand`.
- ~~Animacje grafiki „Photo + title”: GIF w pętli, do 2 MB, pierwsza klatka kompletna (logo i tytuł widoczne), bo część wersji Outlooka pokazuje tylko ją. Wzór efektu i wagi: GIF z maila świątecznego (1,4 MB). Bez animacji w CSS i bez wideo, bo większość programów pocztowych ich nie odtwarza. Składanie GIF-a nie blokuje edycji; panel pokazuje, że trwa, i nie pozwala wysłać przed końcem.~~ **Odpadło: decyzja tj, 23 XII 2026** (nie wybrał żadnej animacji).
- [x] Zdjęcia w mailu: adresy bezwzględne, WebP zamieniany na JPG (Outlook go nie pokazuje), zdjęcia większe niż 1200 px zmniejszane. GIF zostaje bez zmian, powyżej 2 MB panel ostrzega.
- [x] Ekrany w `apps/admin`: lista, edytor z podglądem na żywo, zapis szkicu, kopiowanie, usuwanie szkicu.
- [x] Podgląd, test i wysyłka idą przez stronę (`apps/web`), tak jak dziś podgląd maili: ten sam sekret, a rola konta sprawdzana ponownie po stronie strony. Klucz Resend zostaje tylko tam.
- [x] Odbiorcy: różne adresy z `confirmed_at` z obu list, `news` i `season_one_crew` (zgoda na obu obejmuje newsletter). Adres z obu list dostaje jeden mail. Liczba w panelu i lista do wysyłki pochodzą z jednej funkcji.
- [x] Synchronizacja z Resend przed wysyłką: potwierdzone adresy trafiają do segmentu newslettera („Newsletter”, id w zmiennej `RESEND_NEWSLETTER_SEGMENT_ID`), a z segmentu wypada każdy, kogo nie ma już na naszej liście. Odbiorcy maili świątecznych są w innych segmentach i nigdy nie są dodawani.
- [x] Nieudana albo niepełna synchronizacja zatrzymuje wysyłkę z komunikatem. Nigdy nie wysyłaj „do tych, którzy się zsynchronizowali”.
- [x] Wypisanie: przed każdą wysyłką serwer czyta z Resend stan kontaktów i usuwa z `newsletter_signups` osoby wypisane (decyzja tj z FA-7.20: dane trzymamy, dopóki ktoś jest na liście). Bez webhooka o zmianie kontaktu (decyzja tj, 23 XII 2026: plan Resend mieści jeden webhook i zajmuje go poczta przychodząca).
- [x] Wygrywa ostatnie kliknięcie: kto potwierdził zapis, a potem się wypisał (także z maila świątecznego i także przed pierwszym newsletterem), nie dostaje newslettera; kto się wypisał, a potem zapisał i potwierdził, dostaje. Gdy kolejności nie da się ustalić, nie piszemy. Każdy przypadek ma test.
- [x] Zaplanowana wysyłka: o ustalonej porze robi ją nasz cron, po świeżej synchronizacji, a nie Resend. Zapisy i wypisania do ostatniej chwili są wtedy uwzględnione. „Cancel” przywraca szkic.
- [x] Dwa kliknięcia „Send” albo dwie osoby naraz dają jedną kampanię. Status przejmowany jednym warunkowym zapisem w bazie przed wywołaniem Resend. Po błędzie bez pewnej odpowiedzi status `failed` i sprawdzenie w Resend, bez automatycznego ponawiania.
- [x] „Send” jest nieaktywny, dopóki ta wersja treści nie została wysłana jako test. Zmiana treści po teście blokuje przycisk ponownie.
- [x] Wszystkie linki do fjordanglers.com w mailu dostają `utm_source=newsletter`, `utm_medium=email`, `utm_campaign=<data-temat>`, żeby zapytania z newslettera było widać przy zapytaniu.
- [x] Wersja tekstowa maila z treścią wszystkich bloków i linkiem wypisania.
- [x] Polityka prywatności, ostatnie zdanie akapitu „Newsletter”. Propozycja: „You can leave at any time with the unsubscribe link in every newsletter or by writing to contact@fjordanglers.com; this does not affect what we sent you before.” **STOP: treść zatwierdza tj.**
- [x] Zamknij wiersz FA-7.20 w `docs/deferred-tasks.md`, opisz tabelę w `docs/02-data-model.md`.
- [x] Krótka instrukcja dla Krzycha (jak zrobić i wysłać newsletter, jakie zdjęcia wgrywać), do 1 strony, w `docs/`.

## Gotowe, gdy
- [x] Makieta i 3 przykładowe maile zatwierdzone przez tj, data i decyzja w „Notatkach”.
- [x] Na koncie `staff` da się przejść całość: szkic z wpisu, własna grafika, test, wysyłka z `RESEND_DEV_FAKE=1`. Zrzuty każdego kroku.
- [x] Konto przewodnika i osoba niezalogowana nie otworzą ekranu, nie zapiszą, nie wgrają pliku i nie wyślą. Pokazane na czerwono dla każdej akcji i dla trasy w `apps/web`.
- [x] Test na prawdziwej lokalnej bazie: zapis niepotwierdzony nie trafia do odbiorców; adres z obu list jest raz; wypisany znika. Pokazane na czerwono po usunięciu warunku `confirmed_at`.
- [x] Test: dwa równoczesne „Send” dają dokładnie jedno wywołanie tworzące kampanię.
- [x] Test: błąd w połowie synchronizacji daje 0 wysłanych maili i czytelny komunikat.
- [x] Test: zmiana wysłanego newslettera jest odrzucana przez bazę.
- [x] Test: treść z `<script>` i link `javascript:` nie przechodzą do HTML maila.
- [x] Każdy wysłany HTML i tekst zawiera link wypisania oraz nazwę i adres firmy; test dla każdego zestawu bloków, także pustego.
- [x] Grafika „Photo + title” dla 3 różnych zdjęć i tytułów o długości 10, 40 i 80 znaków: tekst mieści się i jest czytelny, zrzuty w raporcie.
- ~~Każdy efekt animacji na 3 różnych zdjęciach: plik do 2 MB, pierwsza klatka kompletna (test).~~ **Odpadło: decyzja tj, 23 XII 2026** (nie wybrał żadnej animacji).
- [x] Lista kroków próby po wdrożeniu (niżej) jest w raporcie, z dokładnymi miejscami do kliknięcia.
- [x] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` zielone (lint nie gorzej niż `main`).

## Poza zakresem
- Zapis na newsletter pod wpisami na blogu — osobne zadanie.
- Dopisywanie do newslettera 202 osób z maili świątecznych. Obiecaliśmy im jednorazowy mail.
- Automatyczna wysyłka po publikacji wpisu, serie powitalne, segmentowanie odbiorców, testy A/B.
- Śledzenie otwarć i kliknięć.
- AI piszące treść newslettera.
- Przeniesienie edytora bloga do nowego panelu (dziś stary `/admin`, zamknięty dla roli `staff`).
- Zmiany w mailach transakcyjnych i w mailu potwierdzającym zapis.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Obraz ekranu i maili: tj zatwierdza przed kodem.
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia.
- Migracja (PR 1) na prod przed merge'em kodu (PR 2).
- Agent nie wysyła żadnego prawdziwego maila: praca i dowody tylko z `RESEND_DEV_FAKE=1`. Pierwszą prawdziwą wysyłkę klika tj w panelu.
- Resend: agent nie zmienia segmentów, kontaktów, webhooków ani klucza na koncie produkcyjnym.
- Zmienne w Vercel (id segmentu, klucz Resend z pełnym dostępem) ustawia tj. Agent podaje nazwy i miejsca.
- Każdy SQL na produkcji inny niż SELECT — STOP.
- Treść polityki prywatności — tj.

**Przed pierwszym newsletterem robi tj:** konto Krzycha z rolą `staff` (instrukcja z FA-A.04), `RESEND_NEWSLETTER_SEGMENT_ID` i `RESEND_API_KEY` z pełnym dostępem w Vercel (projekt strony, Production).

**Próba po wdrożeniu, robi tj, zanim lista się zapełni:** 3 przykładowe maile i efekty animacji przez „Send test to me” (Gmail i Apple Mail, komputer i telefon); prawdziwa wysyłka, która dojdzie dziś tylko na adresy tj i Krzycha; „Unsubscribe” z jednego adresu, adres znika z listy w panelu, a kolejna wysyłka do niego nie idzie; ponowny zapis i mail znów dochodzi. Przed kliknięciem „Send” tj sprawdza na liście, że nie ma na niej nikogo obcego.

## Weryfikacja
```
supabase db reset
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Decyzje techniczne
- 2026-12-23 · Zaplanowaną wysyłkę uruchamia nasz cron po świeżej synchronizacji · lista jest aktualna co do minut, nie trzeba zgadywać, kiedy Resend liczy segment · odrzucone: `scheduled_at` w Resend.
- 2026-12-23 · O wypisaniach decyduje odczyt kontaktów przed każdą wysyłką · nie zależy od żadnej wiadomości, która mogłaby nie dojść · odrzucone: webhook `contact.updated` (tj: plan Resend mieści jeden).
- 2026-12-23 · Kolejność zgody i wypisania ustala chwila potwierdzenia: strona od razu zdejmuje w Resend stare wypisanie i dodaje adres do segmentu, więc wypisanie znalezione później w segmencie jest nowsze · Resend nie podaje czasu wypisania · odrzucone: nowa kolumna w bazie i traktowanie każdego wypisania spoza segmentu jako starego.
- 2026-12-23 · Wypisany spoza segmentu nie dostaje maila, ale jego zapis zostaje · potwierdzenie nie dotarło do Resend, więc nie wiadomo, co było pierwsze, a usunięcie mogłoby skasować ważną zgodę · odrzucone: usuwanie.
- 2026-12-23 · Potwierdzony adres, który od tego czasu się wypisał, przy ponownym zapisie wraca do „niepotwierdzony” i dostaje zwykły link · inaczej link pokazałby „jesteś na liście” i nie byłoby czego kliknąć · odrzucone: samo zdjęcie wypisania przy wysłaniu formularza, bo formularz może wypełnić ktoś obcy.
- 2026-12-23 · Zapis w Resend po potwierdzeniu idzie po odpowiedzi strony i nigdy jej nie psuje · awaria Resend nie blokuje zapisu.
- 2026-12-23 · Prawdziwa wysyłka i skrzynki pocztowe są sprawdzane po wdrożeniu przez tj, nie przez agenta · agent pracuje bez klucza Resend i z wysyłką udawaną.
- 2026-12-23 · Test „dokładnie tej treści” pilnuje sama baza: skrót (SHA-256) tematu, tekstu podglądu, HTML i tekstu musi zgadzać się ze skrótem wysłanego testu · działa też wtedy, gdy ktoś ominie panel · odrzucone: znacznik „przetestowany” kasowany przy zapisie.
- 2026-12-23 · Powrót do szkicu jest możliwy tylko, zanim poprosimy Resend o kampanię (`campaign_requested_at`) · po niejasnej odpowiedzi mail mógł już wyjść · odrzucone: ponawianie po `failed`.
- 2026-12-23 · Teksty stopki to wiersz `newsletter` w `site_pages` · ten sam prosty zbiór tekstów i ślad w `audit_log` co `/2027` · odrzucone: `email_templates`, bo wymaga tematu, nagłówka i treści.
- 2026-12-23 · Usuwanie szkicu przez funkcję w bazie, z id osoby · ślad ma właściwą osobę · odrzucone: zwykłe DELETE.
- 2026-12-23 · Trasa panelu to `/api/panel-newsletter` · `/api/newsletter` jest już publicznym formularzem zapisu.
- 2026-12-23 · Jedno miejsce rozmowy z Resend (`lib/newsletter/resend.ts`) pyta o `RESEND_DEV_FAKE` i wtedy odpowiada z pamięci · nowe wywołanie nie może ominąć przełącznika · odrzucone: sprawdzanie w każdej funkcji osobno.
- 2026-12-23 · Po skopiowaniu listy segment jest czytany ponownie i musi zgadzać się co do adresu · „prawie wszyscy” zatrzymuje wysyłkę · odrzucone: ufanie odpowiedziom pojedynczych wywołań.
- 2026-12-23 · Grafika „Photo + title” ma nazwę ze skrótu zdjęcia i tekstów · ten sam szkic daje zawsze ten sam mail, więc test i wysyłka są identyczne · odrzucone: nowa nazwa przy każdym złożeniu.
- 2026-12-23 · `sharp` jako jawna zależność strony i dwa pliki fontów TTF w repo · Next i tak używa `sharp`, a `next/og` nie czyta woff2 · odrzucone: usługa zewnętrzna.
- 2026-12-23 · W teście „Unsubscribe” prowadzi do akapitu o newsletterze w polityce prywatności · Resend wstawia osobisty link tylko w kampanii.
- 2026-12-23 · Cron co 5 minut · zaplanowany newsletter wychodzi do ok. 5 minut po ustawionej godzinie; panel to mówi.
- 2026-12-23 · Data w `utm_campaign` to dzień utworzenia szkicu · data wysyłki zmieniałaby mail po teście.
- 2026-12-23 · Panel czyta wpisy z bloga bez pamięci podręcznej · świeżo opublikowany wpis jest od razu do wyboru.

## Notatki z realizacji
- 2026-12-23, tj: newsletter ma się dać robić z nowego panelu bez niego i bez Claude'a, na bazie wpisów z bloga; Krzychu może dodawać własne wizualizacje, bo maile mają być tak fajne jak świąteczny. Zaakceptował pomysł z panelem („spoko pomysł, napisz taska”).
- 2026-12-23, propozycje Claude'a, których tj osobno nie potwierdził: lista bloków, blokada wysyłki bez testu, nadawca „Tymon from FjordAnglers” także przy podpisie Krzycha, usuwanie wypisanych z bazy zamiast oznaczania. Do sprawdzenia przy makiecie.
- 2026-12-23, tj pyta o „bardziej fancy animacje grafiki” → dodane gotowe efekty animacji do „Photo + title”; własny GIF można było wgrać już wcześniej.
- 2026-12-23, tj: zadanie zaakceptowane, segment w Resend przygotowany (zmiana nazwy pustego `General` na „Newsletter”).
- 2026-12-23, tj (makieta na żywo): **zatwierdza ekran i trzy przykładowe maile** („Tak, zatwierdzam”).
- 2026-12-23, tj: z proponowanych animacji nie wybrał żadnej (śnieg, deszcz, mgła, błyski, linka). Panel nie ma pola „Animation” i nie składa GIF-ów; punkty zakresu i kryteria o animacjach odpadają. Własny GIF nadal można wgrać.
- 2026-12-23, tj: tytuł na grafice krojem Fraunces ze strony (wariant B), nie odmianą z maila świątecznego.
- 2026-12-23, odczyt stanu na start: prod zgodny z „Stanem na start” (5 zapisów, 4 potwierdzone, 1 admin, 0 staff). Potwierdzone zapisy to 4 różne adresy.
- 2026-12-23, tj (review raportu): **zdanie w polityce prywatności zatwierdzone** co do słowa: „You can leave at any time with the unsubscribe link in every newsletter or by writing to contact@fjordanglers.com; this does not affect what we sent you before.”
- 2026-12-23, tj: **podgląd na żywo obejrzany i przyjęty**, razem z tekstami stopki pod listą newsletterów. Wyglądu panelu i maila nie zmieniać.
- 2026-12-23, tj: wypisanie usuwa cały zapis, także ten z listy season one crew (10%). Tak zostaje.
- 2026-12-23, tj: **wygrywa ostatnie kliknięcie** (opis w zakresie).
- 2026-12-23, tj: bez webhooka `contact.updated`; plan Resend mieści jeden webhook i używa go poczta przychodząca. Odczyt wypisań przed każdą wysyłką zostaje obowiązkowy.
- 2026-12-23, tj: odbiór, PR #324 i #326 przyjęte: 12 z 12 kryteriów udowodnionych (punkt o animacjach odpadł); migracja na produkcji potwierdzona odczytem; CI zielone na 711d9274. Prawdziwą wysyłkę i skrzynki sprawdza tj po wdrożeniu, według listy w opisie PR #326.
