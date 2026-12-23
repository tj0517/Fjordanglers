---
id: FA-7.22
title: Newsletter w nowym panelu — mail składany z wpisów na blogu i własnych grafik, podgląd, test, wysyłka do potwierdzonych zapisów
stage: 7
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: db/fa-7.22-newsletter (PR 1, sama migracja), feat/fa-7.22-newsletter (PR 2)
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
- Aktualna dokumentacja Resend (nie z pamięci): [create broadcast](https://resend.com/docs/api-reference/broadcasts/create-broadcast), [send broadcast](https://resend.com/docs/api-reference/broadcasts/send-broadcast), [contact.updated](https://resend.com/docs/webhooks/contacts/updated), kontakty i segmenty

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu sam przygotowuje i wysyła newsletter z nowego panelu, bez tj, bez Claude'a i bez wchodzenia do Resend. Treść bierze z bloga, na którym i tak pojawia się nowy wpis mniej więcej co tydzień. Mail ma wyglądać tak dobrze jak świąteczny: duża grafika na górze z tytułem, bloki na ziarnie, prawdziwe logo. Dlatego panel sam składa grafikę ze zdjęcia i tytułu, a obok pozwala wgrać gotową grafikę albo GIF. Mail dostają tylko osoby z potwierdzonym zapisem, a wypisanie działa jednym kliknięciem i jest respektowane także w naszej bazie.

## Stan na start (odczyt kodu, prod i Resend, 23 XII 2026; odtwórz przed startem)
- `newsletter_signups` na prod: 4 potwierdzone wiersze (2 `news`, 2 `season_one_crew`, wszystkie z `/2027`) i 1 niepotwierdzony. To adresy tj i Krzycha. Zostają w tabeli (decyzja tj, 23 XII 2026), pomijamy je tylko w statystykach.
- Opublikowanych wpisów na blogu: 8, każdy ze zdjęciem i opisem. Jeden ma zdjęcie pod adresem względnym (`/hub/norway.jpg`).
- Na prod nie ma żadnego konta `staff`, jest jedno `admin`. Bez konta Krzychu nie wejdzie do panelu.
- Resend: plan mieści 3 segmenty i wszystkie 3 są zajęte. Segment `General` jest pusty, więc nadaje się na newsletter. Kontakty 202 z 1000. Kampanie (broadcasty) nie mają limitu liczby; zwykłe maile mają 100 dziennie.
- `news.fjordanglers.com` jest zweryfikowana w Resend, śledzenie otwarć i kliknięć wyłączone, odbiór poczty wyłączony.
- Webhook w Resend słucha tylko `email.received`. O wypisaniu nasza baza dziś się nie dowie.

## Jak to ma działać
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
- [ ] Odczyt bieżącego stanu: kod z „Kontekstu”, na prod SELECT na `newsletter_signups` (liczby, bez adresów), role w `profiles`, w Resend segmenty, limity i webhooki. Różnice wobec „Stanu na start” w raporcie.
- [ ] Makieta ekranu (lista, edytor, potwierdzenie wysyłki) i 3 przykładowe maile na prawdziwych wpisach: krótki z jednym wpisem, pełny z wszystkimi blokami, z własnym GIF-em. Komputer i telefon. Do tego każdy proponowany efekt animacji jako prawdziwy GIF na zdjęciu FA. **STOP: tj zatwierdza przed fazą 2.**

**Faza 2 — baza (PR 1)**
- [ ] Tabela newsletterów: temat, tekst podglądu, treść (bloki, `jsonb`), podpis, status (`draft`, `scheduled`, `sending`, `sent`, `failed`), `scheduled_at`, `sent_at`, liczba odbiorców, id kampanii w Resend, zamrożony HTML i tekst tego, co wyszło, kto utworzył i kto wysłał. Wysłanego i zaplanowanego newslettera nie da się zmienić (constraint albo trigger).
- [ ] Dostęp: `admin` i `staff` czytają, zapisuje tylko serwer po `requireStaff()`. Zmiana statusu zostawia ślad w `audit_log`.
- [ ] Publiczny bucket na obrazki newslettera: JPG, PNG, GIF, WebP, do 5 MB. Wgrywanie tylko przez podpisany adres wydany po `requireStaff()`.
- [ ] Edytowalne teksty stopki w istniejącym mechanizmie tekstów z panelu, z wartościami startowymi w migracji.

**Faza 3 — kod (PR 2)**
- [ ] Szablon newslettera w `apps/web/src/emails/` na elementach z `_shared.tsx`. Bez kopiowania ich do nowego pliku. Każda treść z panelu jest renderowana jako tekst, nigdy jako HTML; linki tylko `https://`.
- [ ] Składanie grafiki „Photo + title” po stronie serwera, wynik JPG 1200 px szerokości zapisany w buckecie. Fonty z repo, logo z `public/brand`.
- [ ] Animacje grafiki „Photo + title”: GIF w pętli, do 2 MB, pierwsza klatka kompletna (logo i tytuł widoczne), bo część wersji Outlooka pokazuje tylko ją. Wzór efektu i wagi: GIF z maila świątecznego (1,4 MB). Bez animacji w CSS i bez wideo, bo większość programów pocztowych ich nie odtwarza. Składanie GIF-a nie blokuje edycji; panel pokazuje, że trwa, i nie pozwala wysłać przed końcem.
- [ ] Zdjęcia w mailu: adresy bezwzględne, WebP zamieniany na JPG (Outlook go nie pokazuje), zdjęcia większe niż 1200 px zmniejszane. GIF zostaje bez zmian, powyżej 2 MB panel ostrzega.
- [ ] Ekrany w `apps/admin`: lista, edytor z podglądem na żywo, zapis szkicu, kopiowanie, usuwanie szkicu.
- [ ] Podgląd, test i wysyłka idą przez stronę (`apps/web`), tak jak dziś podgląd maili: ten sam sekret, a rola konta sprawdzana ponownie po stronie strony. Klucz Resend zostaje tylko tam.
- [ ] Odbiorcy: różne adresy z `confirmed_at` z obu list, `news` i `season_one_crew` (zgoda na obu obejmuje newsletter). Adres z obu list dostaje jeden mail. Liczba w panelu i lista do wysyłki pochodzą z jednej funkcji.
- [ ] Synchronizacja z Resend przed wysyłką i przed zaplanowaniem: potwierdzone adresy trafiają do segmentu newslettera (id w zmiennej środowiskowej, propozycja: pusty `General`), a z segmentu wypada każdy, kogo nie ma już na naszej liście. Odbiorcy maili świątecznych są w innych segmentach i nigdy nie są dodawani.
- [ ] Nieudana albo niepełna synchronizacja zatrzymuje wysyłkę z komunikatem. Nigdy nie wysyłaj „do tych, którzy się zsynchronizowali”.
- [ ] Wypisanie: przed każdą wysyłką serwer czyta z Resend stan kontaktów i usuwa z `newsletter_signups` osoby wypisane (decyzja tj z FA-7.20: dane trzymamy, dopóki ktoś jest na liście). Dodatkowo webhook `contact.updated` z weryfikacją podpisu robi to od razu. Dokumentacja nie mówi wprost, czy zdarzenie przychodzi po kliknięciu „Unsubscribe”, więc sprawdź to na adresie tj, zanim się na nim oprzesz.
- [ ] Ponowny zapis: ktoś, kto wypisał się wcześniej (także z maila świątecznego), a potem sam się zapisał i potwierdził adres, znów dostaje newsletter. Zdejmij wypisanie w Resend tylko wtedy, gdy `confirmed_at` jest późniejsze niż wypisanie. Gdy nie da się tego ustalić, nie wysyłaj do tej osoby i pokaż to w panelu.
- [ ] Zaplanowana wysyłka: „Cancel” przywraca szkic. Zapisy i wypisania między zaplanowaniem a wysyłką: ustal z dokumentacji i próby, czy Resend liczy segment w chwili wysyłki. Jeśli nie, wysyłkę o czasie robi nasz cron po świeżej synchronizacji.
- [ ] Dwa kliknięcia „Send” albo dwie osoby naraz dają jedną kampanię. Status przejmowany jednym warunkowym zapisem w bazie przed wywołaniem Resend. Po błędzie bez pewnej odpowiedzi status `failed` i sprawdzenie w Resend, bez automatycznego ponawiania.
- [ ] „Send” jest nieaktywny, dopóki ta wersja treści nie została wysłana jako test. Zmiana treści po teście blokuje przycisk ponownie.
- [ ] Wszystkie linki do fjordanglers.com w mailu dostają `utm_source=newsletter`, `utm_medium=email`, `utm_campaign=<data-temat>`, żeby zapytania z newslettera było widać przy zapytaniu.
- [ ] Wersja tekstowa maila z treścią wszystkich bloków i linkiem wypisania.
- [ ] Polityka prywatności, ostatnie zdanie akapitu „Newsletter”. Propozycja: „You can leave at any time with the unsubscribe link in every newsletter or by writing to contact@fjordanglers.com; this does not affect what we sent you before.” **STOP: treść zatwierdza tj.**
- [ ] Zamknij wiersz FA-7.20 w `docs/deferred-tasks.md`, opisz tabelę w `docs/02-data-model.md`.
- [ ] Krótka instrukcja dla Krzycha (jak zrobić i wysłać newsletter, jakie zdjęcia wgrywać), do 1 strony, w `docs/`.

## Gotowe, gdy
- [ ] Makieta i 3 przykładowe maile zatwierdzone przez tj, data i decyzja w „Notatkach”.
- [ ] Na koncie `staff` da się przejść całość: szkic z wpisu, własna grafika, test, wysyłka do segmentu testowego albo na `RESEND_DEV_FAKE`. Zrzuty każdego kroku.
- [ ] Konto przewodnika i osoba niezalogowana nie otworzą ekranu, nie zapiszą, nie wgrają pliku i nie wyślą. Pokazane na czerwono dla każdej akcji i dla trasy w `apps/web`.
- [ ] Test na prawdziwej lokalnej bazie: zapis niepotwierdzony nie trafia do odbiorców; adres z obu list jest raz; wypisany znika. Pokazane na czerwono po usunięciu warunku `confirmed_at`.
- [ ] Test: dwa równoczesne „Send” dają dokładnie jedno wywołanie tworzące kampanię.
- [ ] Test: błąd w połowie synchronizacji daje 0 wysłanych maili i czytelny komunikat.
- [ ] Test: zmiana wysłanego newslettera jest odrzucana przez bazę.
- [ ] Test: treść z `<script>` i link `javascript:` nie przechodzą do HTML maila.
- [ ] Każdy wysłany HTML i tekst zawiera link wypisania oraz nazwę i adres firmy; test dla każdego zestawu bloków, także pustego.
- [ ] Grafika „Photo + title” dla 3 różnych zdjęć i tytułów o długości 10, 40 i 80 znaków: tekst mieści się i jest czytelny, zrzuty w raporcie.
- [ ] Każdy efekt animacji na 3 różnych zdjęciach: plik do 2 MB, pierwsza klatka kompletna (test), ruch płynny w Gmailu i Apple Mail na adresie tj.
- [ ] Maile testowe tylko do tj, 3 przykłady z fazy 1: wygląd potwierdzony przez tj w Gmailu i Apple Mail na telefonie. ID z Resend w raporcie.
- [ ] Pełna próba na adresie tj: zapis, potwierdzenie, newsletter do segmentu z samym tj, „Unsubscribe”, kolejna wysyłka już do niego nie idzie, a wiersza nie ma w `newsletter_signups`. Potem ponowny zapis i mail znów dochodzi.
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` zielone (lint nie gorzej niż `main`).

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
- Żadnego maila do nikogo poza tj. Pierwszą prawdziwą wysyłkę klika człowiek w panelu.
- Resend: agent nie zmienia segmentów, kontaktów, webhooków ani klucza na koncie produkcyjnym. Wyjątek po zgodzie tj: próba na jego adresie.
- Zmienne w Vercel (id segmentu, sekret webhooka, ewentualnie klucz Resend z pełnym dostępem, jeśli obecny pozwala tylko wysyłać) ustawia tj. Agent podaje listę.
- Każdy SQL na produkcji inny niż SELECT — STOP.
- Treść polityki prywatności — tj.

**Przed pierwszym newsletterem robi tj:** konto Krzycha z rolą `staff` (instrukcja z FA-A.04), segment i webhook w Resend.

## Weryfikacja
```
supabase db reset
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Notatki z realizacji
- 2026-12-23, tj: newsletter ma się dać robić z nowego panelu bez niego i bez Claude'a, na bazie wpisów z bloga; Krzychu może dodawać własne wizualizacje, bo maile mają być tak fajne jak świąteczny. Zaakceptował pomysł z panelem („spoko pomysł, napisz taska”).
- 2026-12-23, propozycje Claude'a, których tj osobno nie potwierdził: lista bloków, blokada wysyłki bez testu, użycie segmentu `General`, nadawca „Tymon from FjordAnglers” także przy podpisie Krzycha, usuwanie wypisanych z bazy zamiast oznaczania. Do sprawdzenia przy makiecie.
- 2026-12-23, tj pyta o „bardziej fancy animacje grafiki” → dodane gotowe efekty animacji do „Photo + title”; własny GIF można było wgrać już wcześniej.
