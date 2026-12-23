---
id: FA-7.21
title: Formularze zapytania — widoczny checkbox newslettera i pole telefonu z wyborem kraju (gotowa biblioteka); poprawka podwójnego „Create Link”
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-web
branch: feat/fa-7.21-form-newsletter-phone
pr: 318
depends_on: [FA-7.20]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 7
owner: tj
---

# FA-7.21 — Formularze zapytania: newsletter i telefon

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/02-data-model.md`, sekcja „Added in FA-7.20” — `newsletter_signups`, potwierdzenie mailem
- `docs/tasks/FA-7.20.md` — skąd wziął się zapis na newsletter i co zostawił otwarte
- `packages/db/src/newsletter.ts`, `packages/db/src/season-page.ts`, `apps/web/src/app/api/newsletter/route.ts`, `apps/web/src/app/newsletter/confirm/[token]/page.tsx` — gotowy mechanizm zapisu; teksty maila i strony potwierdzenia leżą w tekstach `/2027`
- `apps/web/src/app/api/inquiries/route.ts` — zapis zapytania, pułapka na boty, powtórki, maile
- `apps/web/src/components/forms/fields.tsx` + `fields.module.css` — `PhoneInput`, `SmsConsentHint`, style `.checkRow` / `.check`
- `apps/web/src/components/inquiry-wizard/` (`wizard-steps.tsx`, `wizard-fields.tsx`, `wizard-state.ts`, `inquiry-wizard.tsx`), `apps/web/src/components/landing/sections/plan-form.tsx`, `suggestion-form.tsx` — trzy formularze
- `apps/web/src/lib/forms/form-steps.ts` — mapa pól na kroki
- `packages/core/src/inquiries/create.ts` — `normalisePhoneForStorage` (`libphonenumber-js`)
- `apps/web/src/app/legal/privacy-policy/page.tsx` — polityka prywatności

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Klient wysyłający zapytanie może jednym kliknięciem zapisać się na newsletter, a zgoda jest widoczna i dobrowolna. Dziś formularz pisze wprost „no newsletter” i nie daje takiej możliwości. Numer telefonu wpisuje się dziś w zwykłe pole tekstowe, bez kraju i formatowania, więc klient musi sam znać i wpisać kierunkowy. Po zadaniu wybiera kraj z listy (albo ma go już ustawiony), wpisuje numer tak, jak podaje go na co dzień, a do bazy trafia pełny numer międzynarodowy.

## Jak to ma wyglądać
Zatwierdzone przez tj 22 XII 2026, zmienione przez tj 23 XII 2026 (telefon nieobowiązkowy, bez tekstu o SMS-ach, błąd znika przy edycji). Dotyczy trzech formularzy: zapytania przy ofercie, „Plan your trip” i „Get my suggestion”.

**Newsletter**
- Ostatni krok (Contact), tuż nad przyciskiem wysyłki: osobny wiersz z checkboxem w stylu strony. Tekst w normalnym rozmiarze, nie drobny druk. Klika się w cały wiersz, nie tylko w kwadracik.
- Tekst: „Send me FjordAnglers news by email: new trips, open dates and reports from the water. Unsubscribe anytime.” + link „Privacy policy”.
- Na starcie odznaczony. Nie jest wymagany: bez zaznaczenia zapytanie wysyła się tak samo i nie ma żadnego komunikatu.
- Po wysłaniu z zaznaczonym polem ekran z podziękowaniem dodaje zawsze to samo zdanie: „One more thing: if you are not on our list yet, open the email we sent you to confirm the newsletter.” Klient dostaje osobny mail z przyciskiem potwierdzenia, ten sam co na `/2027`. Na liście jest dopiero po potwierdzeniu. Adres już potwierdzony nie dostaje drugiego maila.
- W formularzu przy ofercie znika zdanie „We answer you, not a list: no newsletter, no sharing your address with anyone but the guide who makes the offer.” Zostaje jego druga część: „We share your details only with the guide who makes the offer.” Dwa pozostałe formularze tego zdania nie dostają.

**Telefon**
- Jedno pole: po lewej flaga z kierunkowym i strzałką, po prawej numer. Klik we flagę otwiera listę krajów (na telefonie systemową).
- Kraj ustawia się sam: z „Travelling from”, jeśli klient już go wybrał, w innym razie Stany Zjednoczone. Ręcznie wybranego kraju ani wpisanego numeru nic później nie zmienia.
- Kolejność pól zostaje w każdym formularzu taka jak dziś, także tam, gdzie telefon jest przed „Travelling from”.
- Numer formatuje się w trakcie pisania. Wklejony lub wpisany z „+48…” albo „0048…” sam przestawia flagę.
- Zły numer: „Check the number: it looks too short or has a digit wrong.” Pokazuje się tylko, gdy coś jest wpisane.
- Telefon jest nieobowiązkowy: etykieta „Phone (optional)”, bez gwiazdki. Puste pole (także wyczyszczone po błędzie) wysyła zapytanie bez żadnego komunikatu.
- Pod polem nie ma tekstu o SMS-ach ani niczego w jego miejsce. Stary `InquiryWidget` zostaje, jaki jest.

**Błędy pól:** w „Plan your trip” i „Get my suggestion” błąd pola znika, gdy tylko klient zmieni to pole, tak jak w formularzu przy ofercie. Dotyczy wszystkich pól.

**Polityka prywatności:** w akapicie o newsletterze „next to the button” zmienia się na „next to the button or checkbox”. Reszta akapitu bez zmian.

**Czego nie będzie:** zgody na SMS-y marketingowe, zaznaczonego z góry checkboxa, wysyłki newslettera.

## Zakres
- [x] **Link do zaliczki** (zrobione w PR 313, tym samym, który dodał to zadanie): dwa wywołania „Create Link” w tej samej chwili dają jeden aktywny link i jedno `payment.link_sent`. `packages/core/src/stripe/deposit-link.ts`, bez migracji. Agent robiący formularze nic tu nie zmienia.
- [x] Odczyt bieżącego stanu: czy FA-7.20 jest w `main`, czy `newsletter_signups` i `site_pages` są na prod (SELECT z `information_schema`), oraz trzy formularze w kodzie. Bez FA-7.20 w `main` zatrzymaj się.
- [x] **Biblioteka:** `react-phone-number-input` (wersja sprawdzona: 3.4.18) w `apps/web`, użyta wewnątrz wspólnego `PhoneInput` w `components/forms/fields.tsx`, żeby wszystkie trzy formularze dostały ją naraz. Wygląd z `fields.module.css`, bez domyślnego CSS-a biblioteki. Kod pola ładowany dopiero, gdy formularz go potrzebuje (ok. 50 KB gzip).
- [x] **Prefiks „00”:** biblioteka go nie rozumie (sprawdzone: `0048600100200` przy US daje błędny `+10048600100200`), więc zamień wiodące `00` na `+` przed przekazaniem wartości.
- [x] **Kraj:** domyślny z odpowiedzi „Travelling from”, inaczej `US`; `ZZ` („somewhere else”) traktuj jak brak. Zmiana „Travelling from” ustawia kraj telefonu tylko, gdy numer jest pusty i klient nie wybrał kraju ręcznie.
- [x] **Walidacja:** wspólne `phoneError` w `wizard-state.ts` sprawdza numer przez `isValidPhoneNumber`; formularze wysyłają E.164 w `angler_phone` i kraj wybrany przy telefonie w `angler_phone_country`. API przyjmuje to co dziś i **nie** odrzuca zapytania przez numer telefonu.
- [x] Odpowiedzi zapamiętane w przeglądarce sprzed zmiany (numer bez „+”) nie wywracają pola ani formularza.
- [x] **Checkbox:** wspólny komponent na `.checkRow` / `.check`, w kroku Contact trzech formularzy; stan w odpowiedziach formularza, domyślnie `false`.
- [x] **API:** `POST /api/inquiries` przyjmuje opcjonalne `newsletter: boolean`; wartość innego typu znaczy „nie”, nigdy 400. Przy `true`, po zapisaniu zapytania: `requestSignup` z listą `news`, tekstem zgody ze wspólnej stałej po stronie serwera (nie z przeglądarki) i `source_path` strony, potem istniejący mail potwierdzający. Zapytanie podejrzane (pułapka, za szybkie) nie zapisuje i nie wysyła. Adres już potwierdzony nie dostaje drugiego maila. Limit prób z zakresu `newsletter` obowiązuje też tutaj.
- [x] Błąd zapisu na newsletter jest logowany i nie zmienia odpowiedzi 201 ani maili o zapytaniu.
- [x] **Niezależność od `/2027`:** mail i strona `/newsletter/confirm/[token]` działają także, gdy strona `/2027` jest ukryta w panelu (dziś `getSeasonPage()` zwraca wtedy `null`, a potwierdzenie daje 404). Teksty dalej edytowane w tym samym miejscu; sama `/2027` ukryta nadal daje 404.
- [x] Usuń martwy `hint` „no marketing” przy telefonie w `wizard-steps.tsx` (nie wyświetla się, a przeczy checkboxowi).
- [x] **Polityka prywatności:** akapit o newsletterze: co zapisujemy (adres, treść zgody, daty), podstawa (zgoda), jak się wypisać. Wykreśl z `docs/deferred-tasks.md` wiersze FA-7.20 o „no newsletter” i o polityce prywatności.
- [x] Testy: trzy formularze, API, pole telefonu.
- [x] **Zmiany tj z 23 XII 2026:** telefon nieobowiązkowy w trzech formularzach; `SmsConsentHint` tylko w starym `InquiryWidget`, `aria-describedby` wskazuje wyłącznie istniejący błąd; błąd pola znika przy edycji w „Plan your trip” i „Get my suggestion”.
- [x] **Limit żądań per adres (wyjątek od zakresu, zgoda tj z 23 XII 2026):** `clientIpFromHeaders()` czyta `x-vercel-forwarded-for` zamiast `cf-connecting-ip`; bez zmian: jeden poprawny adres IP albo nic, a przy braku nagłówka lub awarii licznika żądanie przechodzi. Zmiennych w Vercelu i bazy w Upstash agent nie rusza.
- [x] STOP — podgląd: działający serwer i adresy trzech formularzy dla tj, na telefonie i na komputerze.

## Gotowe, gdy
- [x] Drugie wywołanie między zajęciem linku a zapisem jego zdarzenia zwraca ten sam link i niczego nie wyłącza — `card-offer.test.ts`, „RED: a second call between the first one's claim and its event keeps the link”; na starym kodzie pada.
- [x] W każdym z trzech formularzy checkbox jest w kroku Contact, odznaczony, z klikalnym całym wierszem i obsługą z klawiatury — test na każdy formularz + zrzuty 390 i 1440 px.
- [x] Bez zaznaczenia: zapytanie zapisane, zero wierszy w `newsletter_signups`, zero maili potwierdzających — test.
- [x] Z zaznaczeniem: jeden wiersz `news` z treścią zgody i `confirmed_at = NULL`, jeden mail; po kliknięciu przycisku z maila `confirmed_at` ustawione — przejście na lokalnym środowisku, wiersz wklejony.
- [x] To samo przejście działa z ukrytą stroną `/2027`; `/2027` daje wtedy 404 — wynik wklejony.
- [x] Red proof: zapis na newsletter rzuca błąd → odpowiedź nadal 201, zapytanie w bazie; zapytanie z wypełnioną pułapką i `newsletter: true` → zero wierszy i maili — testy.
- [x] Pole telefonu, każdy przypadek jako test (wejście → zapisany numer): US `9418754191` → `+19418754191`; PL `600100200` → `+48600100200`; wklejone `+48 600 100 200` przy US → `+48600100200` i flaga PL; `0048600100200` przy US → `+48600100200`; GB `07911123456` → `+447911123456`; numer wpisany przed zmianą kraju zostaje.
- [x] Red proof: `94187` przy US zatrzymuje formularz z komunikatem o złym numerze i fokusem w polu.
- [x] Telefon nieobowiązkowy, test na każdy formularz: puste pole wysyła zapytanie z `angler_phone` = null; `94187` przy US je zatrzymuje; po wyczyszczeniu numeru zapytanie przechodzi.
- [x] Błąd pola znika, gdy to pole jest edytowane, a pozostałe błędy zostają — test na każdy formularz.
- [x] Tekstu o SMS-ach nie ma w trzech formularzach, `aria-describedby` telefonu nie wskazuje nieistniejącego elementu — testy. Treść `SmsConsentHint` w starym `InquiryWidget` bez zmian.
- [x] Limit per adres: nagłówek Vercela jest czytany, podrobiony `cf-connecting-ip` pomijany, 6. żądanie z jednego adresu dostaje 429 na `/api/inquiries` i `/api/newsletter` — testy; na starym kodzie padają.
- [x] W przeglądarce: zapytanie bez telefonu zapisuje się z każdego formularza, a jego karta w panelu otwiera się bez błędów — wynik w PR 318.
- [x] `grep -rn "no newsletter\|no marketing" apps/web/src/components` nic nie zwraca.
- [x] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` oraz `pnpm knip` zielone — wklejone. Lokalnie wszystko poza `build` (testy `db` i `core` za drugim razem), `build` w CI `check` (run 51319260925); szczegóły w PR 318.

## Poza zakresem
- Wysyłka newslettera i przenoszenie potwierdzonych adresów do Resend (deferred FA-7.20).
- Zgoda marketingowa na SMS i WhatsApp.
- Stary formularz `InquiryWidget` (szablon v1) — usuwa go FA-7.17.
- Pola telefonu w panelach admina i przewodnika.
- Poprawianie numerów już zapisanych w bazie.
- Zmiana kolejności pól i kroków.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Bez nowej migracji: `newsletter_signups` z FA-7.20 wystarcza. Jeśli wyjdzie inaczej, STOP.
- Merge dopiero, gdy migracja FA-7.20 jest na prod (`deploy-db.yml`, zatwierdza tj) — inaczej zaznaczone zgody przepadną.
- `db push` na prod wyłącznie przez `deploy-db.yml` — agent go nie uruchamia.
- Testy i podgląd tylko z `RESEND_DEV_FAKE=1`; żadnego maila przez prawdziwego dostawcę.
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test && pnpm knip && pnpm build
```

## Notatki z realizacji
- **2026-12-22, tj:** zgoda newsletterowa w formularzu ma być widoczna i łatwa do kliknięcia; telefon na gotowej bibliotece, bo dziś wpisuje się go dziwnie.
- **2026-12-22, decyzja techniczna:** `react-phone-number-input` · używa `libphonenumber-js`, które już mamy w `packages/core`, więc formularz i zapis do bazy sprawdzają numer tak samo; lista krajów to zwykły `<select>` · odrzucone: `react-international-phone` (ok. 10 KB zamiast 50 KB, ale bez sprawdzania poprawności numeru), `intl-tel-input` (nie sprawdzany).
- **2026-12-22, decyzja techniczna:** zapis przez `newsletter_signups` z FA-7.20 zamiast nowej kolumny w `inquiries` · jedna lista i jedno potwierdzenie.
- **2026-12-22, tj:** „popraw CI i wszystko daj w jednym tasku” — telefon, newsletter i poprawka linku do zaliczki zostają w FA-7.21.
- **2026-12-22, przyczyna błędu linku:** link pojawiał się na zapytaniu, zanim powstało jego zdarzenie z kwotą. Drugie wywołanie w tej przerwie uznawało, że kwota się zmieniła, wyłączało działający link i robiło nowy. Zajęcie linku w bazie z #311 działało poprawnie, ale nie obejmowało tej przerwy. Teraz brak zdarzenia oznacza sprawdzenie kwoty w Stripe, a krok fazy zrobiony przez drugie wywołanie jest pomijany. Lokalnie 150 par wywołań z przesunięciem 0–49 ms: stary kod 81 błędów, nowy 0 (dwa przebiegi).
- **2026-12-22, tj:** zdanie po wysłaniu jest warunkowe i zawsze takie samo: „One more thing: if you are not on our list yet, open the email we sent you to confirm the newsletter.”
- **2026-12-22, tj:** kolejność pól zostaje bez zmian, także tam, gdzie telefon jest przed „Travelling from”.
- **2026-12-22, tj:** obraz z „Jak to ma wyglądać” zatwierdzony.
- **2026-12-22, tj:** polityka prywatności: „next to the button” → „next to the button or checkbox”, nic więcej.
- **2026-12-23:** po wiadomości z podglądem (adresy, miejsca do obejrzenia, pytanie „co zmienić, czy mogę wypchnąć gałąź i otworzyć PR?”) tj odpisał „continue”, bez uwag do wyglądu. PR otwarty na tej podstawie. Wyraźnej akceptacji wyglądu nie ma, więc punkt „STOP — podgląd” zostaje otwarty.
- **2026-12-23, tj:** telefon jest nieobowiązkowy w trzech formularzach („Phone (optional)”); wpisany numer dalej musi być poprawny, wyczyszczone pole przepuszcza zapytanie. Zastępuje „telefon dalej jest wymagany” z 22 XII.
- **2026-12-23, tj:** tekst zgody na SMS-y znika z trzech formularzy, nic go nie zastępuje; stary `InquiryWidget`, polityka prywatności i regulamin bez zmian. Zastępuje „tekst o SMS-ach bez zmian” z 22 XII. Osobna zgoda na SMS-y wraca, zanim wyjdzie jakikolwiek SMS z numeru Twilio (deferred FA-7.21).
- **2026-12-23, tj:** w „Plan your trip” i „Get my suggestion” błąd pola znika przy edycji tego pola, dla wszystkich pól.
- **2026-12-23, tj:** poprawka limitu żądań per adres wchodzi do tego PR jako wyjątek od zakresu. `www.fjordanglers.com` odpowiada `server: Vercel`, bez `cf-ray` (odczyt 2026-12-23), więc nagłówka Cloudflare nie ma. Trzy zmienne limitu ustawia tj w Vercelu, tylko dla Production, przed merge.
- **2026-12-23, tj:** „accepted — close it” — zadanie przyjęte i zamknięte po podglądzie i PR 318 (CI zielone na c9382d13). Merge i trzy zmienne limitu żądań w Vercelu robi tj; wiersz FA-1.45 w deferred zostaje otwarty do sprawdzenia 429 na produkcji.

## Decyzje techniczne
Data · wybór · dlaczego · odrzucone. Wszystkie z 2026-12-22.
- `phoneError` i stan pola w `lib/forms/phone.ts`, nie w `wizard-state.ts` · korzystają z nich trzy formularze i leniwe ładowanie pola · odrzucone: zostawienie w kreatorze, bo dwa pozostałe formularze ciągnęłyby jego stan.
- Pole ładowane przy zbliżaniu się do niego lub fokusie; do tego czasu zwykłe pole, które sprawdza tylko długość · formularz nigdy nie czeka na bibliotekę ani na niej nie staje · odrzucone: blokowanie wysyłki do czasu załadowania.
- Kraj pokazywany przy telefonie wyznacza nasz kod, a nie biblioteka · biblioteka przy „+44…” trzyma flagę USA do ostatniej cyfry, a ręcznie wybraną Wielką Brytanię zmienia na Guernsey (07911) · odrzucone: jej własny wybór.
- Klawisz, który nie dodaje cyfry (spacja w „+48 600…”), nie trafia do biblioteki · bierze go za Backspace i kasuje numer · odrzucone: wyłączenie jej formatowania.
- Flagi to 245 plików w `public/flags` (kopia z `country-flag-icons`, MIT) · pobierana jest tylko pokazywana, z naszej domeny · odrzucone: domyślny zewnętrzny adres biblioteki i flagi w paczce kodu.
- Zapis na newsletter działa po odpowiedzi (`after()`) · nie opóźnia zapytania, nie zmienia 201 i z czasu odpowiedzi nie widać, czy adres jest na liście · odrzucone: zapis przed odpowiedzią.
- Osobna funkcja `requestSignupUnlessConfirmed` · formularz `/2027` zachowuje się bez zmian · odrzucone: zmiana `requestSignup`.
- `source_path` ustala serwer: podana strona, jeśli naprawdę ma ten formularz lub pokazuje tę ofertę, inaczej strona oferty · przeglądarce nie ufamy.
- Ponowne zapytanie tej samej osoby też może zapisać na newsletter · to osobna zgoda, z własnym limitem prób · odrzucone: pomijanie powtórek.
- (2026-12-23) Pole telefonu osobno zgłasza edycję klienta (`onEdit`) · po załadowaniu pole samo przepisuje „94187” na „+194187” i to nie może skasować błędu · odrzucone: kasowanie błędu przy każdej zmianie wartości.
- (2026-12-23) Cyfry, z których nie da się złożyć numeru, zostają w polu i dają błąd · puste pole przechodzi, więc nie mogą po cichu zniknąć · odrzucone: czyszczenie pola jak dotąd.
- (2026-12-23) Adres klienta z `x-vercel-forwarded-for`, nie z `x-forwarded-for` · według dokumentacji Vercela (vercel.com/docs/headers/request-headers, stan z 2026-11-20) oba są takie same, Vercel nadpisuje wartość od klienta, a `x-forwarded-for` mogłoby zmienić proxy stojące przed Vercelem · odrzucone: `cf-connecting-ip`, bo strona nie jest za Cloudflare.
