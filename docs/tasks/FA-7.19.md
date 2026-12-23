---
id: FA-7.19
title: Nowy branding maili + teksty w panelu + odpowiedzi w tym samym wątku poczty + załączniki w wysyłce — layout (krem, logo, grain), karta-bilet, stopka listu z sygnetem, maile wewnętrzne
stage: 7
status: done
difficulty: XL
model: fable
model_approved: fable by tj 2026-12-20
effort: max
agent: fa-web
branch: feat/email-branding (PR 2), feat/email-branding-db (PR 1)
pr: [292, 293]
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 26
owner: tj
---

# FA-7.19 — Nowy branding maili + teksty w panelu + wątki poczty + załączniki

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/02-data-model.md` + `docs/audit/rebuild-audit-db-aug-2026.md` — nowa tabela na teksty maili
- `docs/05-agent-operations.md` §3 — kolejność migracja → kod, `deploy-db.yml`
- `packages/core/src/channels/email.ts`, `packages/core/src/messages/send.ts`, `apps/web/src/actions/messages.ts` (~l. 325), `apps/web/src/app/api/webhooks/email-inbound/route.ts`, `apps/web/src/app/api/inquiries/route.ts` (~l. 410) — cały obieg wątku maila
- Dokumentacja Resend: `attachments` w `POST /emails` (limit rozmiaru maila, `content` base64 vs `path` URL) — sprawdź aktualną, nie z pamięci
- RFC 5322 §3.6.4 (`Message-ID`, `In-Reply-To`, `References`) i zasady wątkowania Gmaila (ten sam temat po „Re:” + nagłówki) — sprawdź w dokumentacji, nie z pamięci
- `apps/admin/src/app/(panel)/bot-settings` — wzór prostego ekranu ustawień w nowym panelu; role z FA-A.04
- `docs/design/iceland-2026-12/STYLE.md` — paleta, typografia, ramka 3D `.b3d` (§1–§3), te same zasady obowiązują w mailach
- `apps/web/src/emails/_shared.tsx` — dzisiejszy wspólny layout i style (do przepisania)
- `apps/web/src/emails/*.tsx` — 7 szablonów React Email
- `packages/core/src/channels/email.ts` — `textToHtml()`: HTML ręcznych odpowiedzi z panelu („listy od Tymona”)
- `apps/web/src/app/api/cron/offer-sla/route.ts` — ręcznie sklejany HTML maila „SLA alert”
- `apps/web/src/lib/email.test.ts`, `apps/web/src/app/api/cron/offer-sla/route.test.ts` — testy, które nie mogą się zepsuć
- Wzór wizualny: canvas „FA – branding maili” (https://claude.ai/artifact/BFJNi2BSoUPLNUWqy7X2st) — artboardy 1 Inquiry, 3 List, 4 Zaliczka, 5 Wewnętrzne. Artboard 2 (Oferta) to wzór na przyszłość, nie wdrażać jego treści.
- Assety w `docs/design/email-2026-12/assets/` (skopiować do `apps/web/public/brand/email/`): `email-hero-iceland.jpg` (zdjęcie nagłówka maila z zapytaniem, 2× dla 600×240), `email-grain-steps.jpg` (blok „What happens next”), `email-grain-footer.jpg` (stopka, granatowa skala). Logo: istniejące `public/brand/dark-logo.png`, `white-logo.png`, `sygnet.png`.

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Maile FA wyglądają dziś jak systemowy formularz: szare tło #F8FAFB, zielony box z ✅, pełny UUID jako numer, stopka „across Scandinavia”, a ręczne odpowiedzi to goły Arial 14 px bez podpisu. Po zadaniu każdy mail ma wygląd stron FA: kremowe tło, prawdziwe logo (nigdy logo złożone z fontu), Fraunces/Georgia w nagłówkach, karta-bilet ze szczegółami z ramką 3D i ciemne bloki z ziarnem wypalonym w obrazku. Ręczne odpowiedzi zostają osobiste (zwykły tekst), dostają tylko stopkę z sygnetem. Teksty maili do klienta (temat, preheader, nagłówek, akapity, kroki, przycisk) są edytowalne w nowym panelu (`admin.fjordanglers.com`), zgodnie z zasadą FA „treści nigdy na sztywno w kodzie”; w kodzie zostaje tylko układ. Każdy mail do klienta w sprawie jednego zapytania (auto „Inquiry received”, odpowiedzi z panelu, odpowiedzi agenta, link do zaliczki) ląduje u klienta w JEDNYM wątku poczty, a odpowiedź klienta trafia do tego samego wątku — dziś każda odpowiedź tworzy nowy wątek. Przy odpowiedzi do klienta z panelu da się dodać załączniki (np. PDF z planem, zdjęcia, mapa) i wysłać je w tym samym wątku. Adresaci i warunki wysyłki się nie zmieniają.

## Jak to ma wyglądać
Uzgodnione z tj 20.12.2026. Budujemy dokładnie to; każde odstępstwo to pytanie do tj, nie decyzja agenta.

- **Klient po wysłaniu formularza** dostaje maila w nowym wyglądzie: logo, zdjęcie, „Thanks, William”, karta-bilet z jego zapytaniem i numerem w rodzaju FA-7548, trzy kroki, podpis Tymona, stopka. Zdjęcie i kraj nazwany w tekście pasują do kraju klienta: Islandia, Nowa Zelandia, Chile, Argentyna, Norwegia. Inny albo nieznany kraj: ten sam układ, bez zdjęcia, a tekst nie nazywa złego miejsca.
- **Dalsza rozmowa** to zwykłe listy bez grafiki, ze stopką z sygnetem. Wszystkie maile z panelu, maile AI i link do zaliczki są u klienta w jednym wątku.
- **Koniec listu:** podpis wpisany ręcznie na samym końcu („Tymon”, „FjordAnglers”) znika, „Best,” zostaje, a po nim jest stopka z sygnetem, „Tymon”, „Co-founder, FjordAnglers” i linkiem. Imię pada raz.
- **tj w dzisiejszym panelu:** temat jest zablokowany na temat wątku; można go odblokować, co świadomie zaczyna nowy wątek. Pliki dodaje przyciskiem albo przeciągnięciem; lista pokazuje nazwę i rozmiar i pozwala usunąć plik. Po wysłaniu pliki widać w rozmowie i da się je pobrać. Zły typ albo rozmiar daje czytelny komunikat i nic nie wychodzi.
- **tj i Krzychu w nowym panelu:** sekcja „Emails” z listą maili, edycją tekstów, podglądem na żywo i „Send test to me”. Nieznana zmienna blokuje zapis, z komunikatem.
- **Maile do zespołu:** granatowy pasek TEAM, tag typu, trzy kafelki, przycisk „Open in admin”.

Uzgodnione szczegóły:
- Edytowalne są trzy maile do klienta: zapytanie przyjęte, link do zaliczki, zaliczka potwierdzona. Reset hasła i mail do przewodnika o rezerwacji dostają tylko nowy wygląd.
- Mail z linkiem do zaliczki ma temat „Re: ” + temat wątku zamiast „Action required”.
- Mail automatyczny widać w rozmowie, ale lista Inquiries dalej pokazuje jako ostatnią wiadomość klienta.
- Rozmowy już trwające zachowują swój ostatni temat.
- Odpowiedź przewodnika na naszego maila trafia do rozmowy jako wiadomość przewodnika i nie uruchamia AI.
- Załączniki idą tylko do klienta, razem do 25 MB na wiadomość.

## Zakres
- [ ] Odczyt bieżącego stanu bazy: bieżącym zapytaniem (nie z pamięci, notatek ani pliku typów) sprawdź, że tabeli na teksty maili nie ma, i odczytaj definicję `audit_log` oraz ról z FA-A.04.
- [ ] Odczyt bieżącego stanu kodu: otwórz `_shared.tsx`, każdy szablon w `src/emails/`, `textToHtml()` i HTML w `offer-sla/route.ts`; wypisz w raporcie, który mail kto wysyła i kiedy (z wywołań w kodzie), łącznie z tym, które są wyłączone (`POST_DEPOSIT_PARTY_EMAILS_ENABLED = false`).
- [ ] `EmailLayout` od nowa: tło `#F3EDE4`, nad kartą `dark-logo.png` 170 px (po lewej) + krótka etykieta po prawej (np. `Ref FA-xxxx`), karta `#FDFAF7` 600 px z `border-radius:16px` i ramką `1px #E3DBCE`, stopka = blok z `email-grain-footer.jpg` jako `background-image` na komórce tabeli z `bgcolor="#0A2E4D"` jako fallback (Outlook desktop), w niej `white-logo.png` 160 px, linia „Boutique fly fishing with local guides · Iceland · Norway · New Zealand · Patagonia” (`#EEF2F5`) i przycisk do fjordanglers.com (pomarańczowy, ramka 3D kremowa).
- [ ] Tokeny w `_shared.tsx`: kolory tylko z palety STYLE §1; nagłówki `Fraunces, Georgia, serif` 700; tekst `'DM Sans', Arial, sans-serif` 16/26; eyebrow 12 px uppercase `#E67E50`. Usunąć `successBox` (zielony) i szare #F8FAFB/#6B7280/#9CA3AF.
- [ ] Komponent `TicketCard` (karta-bilet): `#FDFAF7`, ramka 3D granat (1.5 px góra/lewo, 5 px prawo/dół), tag beżowy (np. „Your request”), krótki numer po prawej, tytuł Fraunces 24, siatka 2 kafelków `#F3EDE4` (etykieta 11 px uppercase + wartość 16 px bold), pod przerywaną linią wiersz z terminem/kwotą na pomarańczowo. Zastępuje `DetailRows` w mailach do klienta.
- [ ] Komponent `GrainSteps`: blok na całą szerokość karty z `email-grain-steps.jpg` (fallback `#0A2E4D`), eyebrow `#F6B596`, tytuł biały, 3 kroki z kółkami (1–2 jasne, ostatni pomarańczowy), tekst `#C9D6E2`.
- [ ] Krótki numer zapytania: `FA-` + pierwsze 4 znaki hex UUID wielkimi literami (wzór: `754803b6-…` → `FA-7548`); jedna funkcja, użyta wszędzie zamiast pełnego UUID.
- [ ] `inquiry-received-angler`: wg artboardu 1 — zdjęcie nagłówka, eyebrow „Inquiry received”, H1 z imieniem, akapit z datą odpowiedzi (SLA), `TicketCard`, `GrainSteps` „What happens next”, prośba o odpowiedź, podpis „Tymon”. W powitaniu tylko imię (pierwszy wyraz `angler_name`), nie pełne imię i nazwisko.
- [ ] `deposit-link-angler`, `deposit-confirmed-angler`, `booking-confirmed-guide`, `password-reset`: nowy layout + `TicketCard` tam, gdzie są szczegóły; jeden główny przycisk na mail (pomarańczowy, ramka 3D granat). Teksty bez zmian merytorycznych, tylko pod nowy układ.
- [ ] Maile wewnętrzne (`inquiry-received-fa`, `deposit-confirmed-fa`, SLA alert w `offer-sla/route.ts`): wg artboardu 5 — granatowy pasek z `white-logo.png` + „TEAM”, tag typu (pomarańczowy = do działania, beżowy = info), 3 kafelki z liczbami, przycisk „Open in admin”. Tematy z prefiksem `[Inquiry]`, `[Deposit]`, `[SLA]`, bez emoji. SLA alert przenieść na React Email (`src/emails/offer-sla-fa.tsx`), żeby korzystał z tego samego layoutu.
- [ ] `textToHtml()` (ręczne odpowiedzi): bez nagłówka i zdjęć; tekst `Arial, Helvetica, sans-serif` 16 px / 26 px, kolor `#1F3347`; na końcu stała stopka: `sygnet.png` 56 px + „Tymon” (Georgia bold 20) + „Co-founder, FjordAnglers” + link fjordanglers.com (pomarańczowy). Wersja `text` dostaje tę samą stopkę w zwykłym tekście. Treść pisana w panelu bez zmian.
- [ ] Wersja tekstowa (plain text) każdego maila sensowna — bez sklejonych etykiet typu „TripMulti-Day…”.
- [ ] Migracja: tabela `email_templates` (klucz szablonu jako PK, np. `inquiry_received_angler`; pola tekstowe: `subject`, `preheader`, `eyebrow`, `heading`, `body` (akapity), `steps` (jsonb, lista {title, text}), `cta_label`, `signature`; `updated_at`, `updated_by`), RLS: odczyt i zapis tylko dla ról panelu (owner + staff z FA-A.04), serwer czyta kluczem serwisowym. Seed w tej samej migracji = dzisiejsze teksty z szablonów (po nowym copy z canvasu dla Inquiry).
- [ ] Zmienne w tekstach: `{firstName}`, `{tripTitle}`, `{replyBy}`, `{guideName}`, `{dates}`, `{ref}` — jedna funkcja podstawiająca, nieznana zmienna = błąd walidacji przy zapisie w panelu (nie cicho pusty tekst w mailu).
- [ ] Odczyt w wysyłce: każdy szablon do klienta bierze teksty z `email_templates`; gdy wiersza brak albo odczyt się nie uda — domyślne teksty z kodu + `console.error` (mail nie może przestać wychodzić przez CMS).
- [ ] Ekran w `apps/admin`: sekcja „Emails” — lista szablonów, edycja pól, podgląd na żywo (ten sam `render()` co wysyłka, przykładowe dane), przycisk „Send test to me” (tylko na adres zalogowanego), zapis z wierszem w `audit_log`.
- [ ] Teksty maili wewnętrznych i stopka listu (`textToHtml`) zostają w kodzie — to nie treść marketingowa.
- [ ] Wątki poczty — stan dziś (potwierdzony odczytem kodu 20.12): (a) auto „Inquiry received” wychodzi bez `Message-ID` i nie jest zapisane w `messages`, więc nic się do niego nie podpina; (b) webhook `email-inbound` nie zapisuje nagłówka `Message-ID` maila klienta (`parseInbound` bierze `email_id` z Resend jako `threadKey`, a to nie jest Message-ID); (c) odpowiedź z panelu bierze `thread_key` ostatniego WYCHODZĄCEGO maila, nie ostatniego maila klienta; (d) `References` zawiera jedno id zamiast całego łańcucha; (e) temat odpowiedzi jest dowolny (np. „Re: Your Iceland inquiry — William” po „Inquiry received — Multi-Day…”), a Gmail łączy wątek tylko przy tym samym temacie. Odtwórz to w raporcie na prawdziwym zapytaniu (SELECT na `messages` + nagłówki z Resend) zanim cokolwiek zmienisz.
- [ ] Jeden temat wątku na zapytanie: ustalany przy pierwszym mailu do klienta (auto „Inquiry received”; tekst z `email_templates`), zapisany przy zapytaniu; każdy kolejny mail do klienta ma `Re: <temat wątku>`. Pole tematu w panelu przy odpowiedzi domyślnie zablokowane na temat wątku (zmiana = świadomie nowy wątek).
- [ ] Auto „Inquiry received” i „deposit link” wysyłane z `Message-ID` i zapisywane jako wiadomość wychodząca w `messages` (żeby były początkiem łańcucha).
- [ ] Inbound: z Resend Receiving API pobierz nagłówki maila klienta (`Message-ID`, `In-Reply-To`, `References`) i zapisz je; dopasowanie do zapytania najpierw po `In-Reply-To`/`References` → nasz `Message-ID`, dopiero potem po adresie e-mail.
- [ ] Wysyłka odpowiedzi: `In-Reply-To` = `Message-ID` OSTATNIEJ wiadomości w wątku (przychodzącej lub wychodzącej), `References` = pełny łańcuch (przycięty wg RFC przy długich wątkach). Dotyczy panelu, agenta AI i Closera (wspólna funkcja w `packages/core`).
- [ ] Załączniki w wysyłce: w okienku odpowiedzi do klienta (panel, w którym dziś działa `sendMessageFromThread` — `apps/web/src/actions/messages.ts`; logika w `packages/core/src/messages/send.ts`, żeby nowy panel z FA-A.24 użył tej samej) — przycisk „Attach” i przeciąganie plików, lista dodanych z nazwą/rozmiarem i usuwaniem przed wysyłką.
- [ ] Pliki do prywatnego bucketu Storage (np. `message-attachments`, ścieżka `<inquiry_id>/<message_id>/<nazwa>`), wysyłka do Resend jako `attachments`; zapis w bazie, które pliki poszły z którą wiadomością (tabela lub kolumna jsonb — migracja w tym zadaniu), widoczne w wątku w panelu z linkiem do pobrania (podpisany URL).
- [ ] Limity sprawdzane przed wysyłką z czytelnym komunikatem: suma ≤ limit Resend (z dokumentacji), dozwolone typy: PDF, JPG/PNG/HEIC/WEBP, DOCX/XLSX; nazwa pliku oczyszczona. Załącznik nie może zgubić nagłówków wątku.
- [ ] Wersja tekstowa maila wymienia nazwy załączników.
- [ ] Jeśli potrzebna kolumna (np. `messages.rfc_message_id`, `messages.references`, `inquiries.email_thread_subject`) — migracja w tym samym zadaniu, backfill tylko tam, gdzie dane da się odtworzyć z Resend; bez zgadywania.
- [ ] Podgląd: `pnpm --filter web email dev` (albo skrypt eksportu React Email) — zrzuty każdego maila do `docs/design/email-2026-12/` i do raportu.

## Gotowe, gdy
- [ ] `grep -rn "F8FAFB\|across Scandinavia\|successBox\|✅\|⏱" apps/web/src/emails apps/web/src/app/api/cron/offer-sla packages/core/src/channels` → brak wyników.
- [ ] `grep -rn "Fjord<\|FjordAnglers</" apps/web/src/emails` → logo wyłącznie jako `<Img>` z `/brand/*.png`, nigdy tekst udający logo.
- [ ] Każdy szablon renderuje się (`render()`) bez błędu — test jednostkowy na każdy szablon, w tym nowy `offer-sla-fa`.
- [ ] Test `textToHtml()`: wynik zawiera stopkę z `sygnet.png` i „Tymon”, linki dalej klikalne, HTML dalej escapowany (test z `<script>` w treści pokazany na czerwono przed poprawką escapowania, jeśli ją ruszasz).
- [ ] Test krótkiego numeru: `754803b6-4e2b-…` → `FA-7548`.
- [ ] Tematy maili wewnętrznych zaczynają się od `[Inquiry]` / `[Deposit]` / `[SLA]` — sprawdzone w testach `email.test.ts` i `offer-sla/route.test.ts`.
- [ ] Migracja przechodzi na lokalnym stacku od zera (`supabase db reset`), seed tworzy wiersz dla każdego szablonu do klienta — wynik zapytania w raporcie.
- [ ] RLS pokazany na czerwono: zapis do `email_templates` z kontem bez roli panelu i z `anon` odrzucony (wynik w raporcie).
- [ ] Zmiana tekstu w panelu → podgląd i mail testowy pokazują nowy tekst bez deployu; wiersz w `audit_log` (zapytanie w raporcie).
- [ ] Brak wiersza w `email_templates` → mail wychodzi z domyślnym tekstem (test jednostkowy).
- [ ] Zapis z nieznaną zmienną (`{foo}`) odrzucony z komunikatem — test.
- [ ] Wątek end-to-end (na adresie tj, Gmail): formularz → auto „Inquiry received” → odpowiedź tj z maila → odpowiedź z panelu → kolejna odpowiedź tj → odpowiedź agenta: wszystko w JEDNYM wątku w Gmailu i w Apple Mail. Zrzut wątku + nagłówki (`Message-ID`/`In-Reply-To`/`References`) każdego maila w raporcie.
- [ ] Pokazany na czerwono: test łańcucha nagłówków (odpowiedź do maila klienta ma jego `Message-ID` w `In-Reply-To`, pełne `References`, temat `Re: <temat wątku>`) napisany przed zmianą — czerwony na `main`, zielony po zmianie.
- [ ] Inbound z `In-Reply-To` = nasz `Message-ID` przypina się do właściwego zapytania także z innego adresu niż w formularzu (test).
- [ ] Załączniki end-to-end (na adres tj): odpowiedź z panelu z PDF + zdjęciem → dochodzi w tym samym wątku Gmaila z oboma plikami do otwarcia; wiadomość w panelu pokazuje oba pliki z działającym pobraniem. ID z Resend i zrzut w raporcie.
- [ ] Za duży plik / niedozwolony typ odrzucony przed wysyłką z komunikatem, nic nie wychodzi do Resend (test).
- [ ] RLS bucketu pokazany na czerwono: `anon` i konto bez roli panelu nie odczyta ani nie zapisze pliku (wynik w raporcie).
- [ ] Zrzuty wszystkich maili (desktop 600 px + telefon 375 px) w `docs/design/email-2026-12/` i w raporcie.
- [ ] Wysłany 1 mail testowy każdego typu na adres tj (nie do klienta) — ID z Resend w raporcie; tj potwierdza wygląd w Gmailu i Apple Mail.
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` zielone (lint: nie gorzej niż `main`).

## Poza zakresem
- Włączanie wyłączonych maili (`POST_DEPOSIT_PARTY_EMAILS_ENABLED` zostaje `false`) — tylko nowy wygląd.
- Mail „Oferta + link do zaliczki” w nowym kształcie (artboard 2) — odłożony decyzją tj z 20.12.2026.
- Zmiana nadawcy na „Tymon from FjordAnglers” — to zmiana env `FA_FROM_EMAIL` w Vercel, robi tj po merge'u.
- Edytor wizualny układu maili (kolejność bloków, zdjęcia) — w panelu tylko teksty.
- Wersje językowe maili.
- Zmiany adresatów, warunków wysyłki i SLA.
- Wątkowanie WhatsApp/SMS — tylko e-mail.
- Załączniki przychodzące od klienta (pokazywanie w panelu) i załączniki w WhatsApp/SMS — osobne zadanie.
- Załączniki w mailach automatycznych.
- Newslettery / broadcasty.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj) — agent go nie uruchamia.
- Kolejność migracja → kod wg `docs/05-agent-operations.md` §3: kod czytający `email_templates` nie trafia do `main` przed migracją na prod (fallback do tekstów z kodu jest, ale nie zastępuje tej kolejności).
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, z notatek ani z pliku typów.
- Każdy SQL na produkcji inny niż SELECT — STOP, akceptacja tj.
- Wysyłka testowa wyłącznie na adres tj; żadnego maila do prawdziwego klienta ani przewodnika.
- Bez zmian env w Vercel (w tym `FA_FROM_EMAIL`) — robi tj.

## Weryfikacja
```
supabase db reset
pnpm typecheck && pnpm lint && pnpm test && pnpm build
grep -rn "F8FAFB\|across Scandinavia\|successBox\|✅\|⏱" apps/web/src/emails apps/web/src/app/api/cron/offer-sla packages/core/src/channels
```

## Notatki z realizacji
- 20.12.2026 (tj, wątek „Stwórz nowy branding mailingu”): kierunek zatwierdzony na canvasie; logo zawsze z pliku; grain w kolorach FA (granatowa skala), max 2 bloki grain na mail; w stopce listu sygnet zamiast kółka z inicjałem, bez dodatkowego logo; oferta odłożona. Teksty maili do klienta edytowalne w panelu w TYM zadaniu (decyzja tj na karcie, 20.12.2026) → L, Opus. Wątki poczty dopięte do tego zadania (tj, 20.12.2026) → XL. Załączniki w wysyłce z panelu dopięte (tj, 20.12.2026). Model: Fable, zatwierdzony przez tj na karcie 20.12.2026.
- Grain nie może być z CSS (`mix-blend-mode` nie działa w klientach pocztowych) — jest wypalony w JPG. Generator: `docs/design/email-2026-12/assets/grain-navy.py`.
- 20.12.2026 — trzy odpowiedzi tj przed startem: (1) zdjęcie w mailu „zapytanie przyjęte” osobne dla każdego kraju; (2) podpis wpisany ręcznie na końcu listu zastępuje stopka z sygnetem; (3) wszystko wychodzi razem, w jednym zadaniu (wygląd, teksty w panelu, wątki, załączniki).
- 20.12.2026 — pytanie agenta, odpowiedź tj „Zbuduj i oznacz”: zaprojektowanego maila „link do zaliczki” nie wysyła dziś żaden przycisk w panelu (link idzie listem pisanym przez AI, który tj wysyła z okna odpowiedzi), a „Deposit confirmed” jest wyłączony. Oba dostają nowy wygląd i edycję tekstu, a na liście maili w nowym panelu mają dopisek, że teraz nie są wysyłane. Podłączenie maila z linkiem to osobne zadanie.
- 20.12.2026 — ustalenia z kroku 0 (odczyt produkcji i kodu), które kształtują rozwiązanie: (a) z trzech edytowalnych maili do klienta dziś wychodzi tylko „Inquiry received”; maila z linkiem do zaliczki nie wysyła żaden ekran, „Deposit confirmed” i mail do przewodnika są wyłączone flagą; (b) Resend/SES podmienia nasze `Message-ID`, więc `thread_key` nie jest znane żadnej skrzynce; (c) kopie maili, które tj wysyła z Zoho, dochodzą do webhooka, ale adresatem koperty jest adres przekierowania, więc żadna nie została dotąd zapisana (0 wierszy) — po zmianie będą widoczne w rozmowie i liczą się jako odpowiedź człowieka; (d) `requested_dates` to lista pojedynczych dni, a 56 ze 138 zapytań z ostatnich 120 dni nie ma dat — `{dates}` często jest puste.
- 20.12.2026 — pytanie agenta, odpowiedź tj „Przełącznik”: nad podglądem maila w sekcji „Emails” jest wybór przykładu (Islandia / Nowa Zelandia / bez kraju); „Send test to me” wysyła wybrany przykład.
- 20.12.2026 — stan po budowie PR 2: sekcji „Emails” nowego panelu nie da się zostawić uruchomionej w pipeline, bo `wf-pipe` zapisuje ustawienia tylko dla `apps/web`; przeszła test w przeglądarce (`apps/admin/e2e/emails.spec.ts`, który sam uruchamia panel i stronę), zrzuty są w `.playwright-mcp/fa-7.19/`.
- 20.12.2026 — wybór zdjęć (tj): Nowa Zelandia B, Norwegia B, Chile B, Argentyna B. Wszystkie cztery mają ten sam kadr co zdjęcie Islandii (1200×480) i leżą w `apps/web/public/brand/email/` jako `email-hero-<kraj>.jpg`.
- 20.12.2026 — wygląd zaakceptowany (tj): wszystkie maile w 600 i 375 px, pole odpowiedzi w dzisiejszym panelu i sekcja „Emails” w nowym panelu — bez uwag. Maile testowe nadal czekają na osobną zgodę.
- 20.12.2026 — zgoda tj na maile testowe: 11 maili, tylko na adres tj, przez konektor Resend, z przykładowymi danymi i przedrostkiem `[Test]` w temacie. Wysłane pojedynczo 20.12.2026, Resend zgłasza wszystkie jako doręczone. Id Resend: Inquiry received — client, Iceland `01a29549-4b94-7c1b-b5c7-1066daf3519e`; Inquiry received — client, New Zealand `01a2954a-2c6a-76a4-904f-a78a08801f6e`; Inquiry received — client, no country `01a2954a-e3c7-7acd-b481-22339d74f675`; Deposit link — client `01a2954b-a321-7db2-98d8-578b945cc224`; Deposit confirmed — client `01a2954c-8dd6-7702-98bf-dc2fc2f52f34`; Password reset `01a2954d-0e46-72c4-8025-b525f2e45ce7`; Booking confirmed — guide `01a2954d-a553-7e3a-8fb1-01ff36cc2dca`; Team: new inquiry `01a2954e-2dcf-7e4a-b161-c799c4dfb061`; Team: deposit received `01a2954e-adf9-7477-89d3-5aeab8885205`; Team: offer SLA `01a2954f-57ee-7711-b359-f630d1e515c2`; Letter (plain reply with the sygnet footer) `01a2954f-7a3f-77e6-a870-8b52fe6552b5`. HTML z `emails:export` przeszedł przez agenta jako tekst (bez porównania bajt po bajcie), znaki spoza ASCII jako encje, krótsze niewidoczne wypełnienie po linii podglądu. Uwagi tj do wyglądu w Gmailu i Apple Mail — otwarte.
- 20.12.2026 — drugi wybór zdjęć nagłówka (tj): pierwsze cztery zdjęcia tj odrzucił („fatalnie”: kadry-paski wycięte z pionowych zdjęć). Nowy wybór z poziomych zdjęć ≥1200 px, już opublikowanych na fjordanglers.com: Nowa Zelandia A, Norwegia A, Chile A, Argentyna A, Islandia A (zdjęcie Islandii też wymienione). Pliki `apps/web/public/brand/email/email-hero-<kraj>-v2.jpg` (1200×480); nowe nazwy, żeby Gmail nie pokazywał zapamiętanej kopii starych. Pięć zastąpionych plików usunięte w tym samym PR.
- 20.12.2026 — zgoda na zdjęcia (decyzja tj): przewodnicy, z których stron ofert pochodzą zdjęcia Nowej Zelandii, Chile i Argentyny, mają w bazie `photo_marketing_consent = false`. tj zdecydował użyć tych zdjęć w mailach mimo to i bez pytania przewodników.

## Decyzje techniczne
Format: data · wybór · dlaczego · co odrzucone.
- 20.12.2026 · zmianę tekstu maila zapisuje w `audit_log` wyzwalacz na `email_templates`, z `record_id` NULL i kluczem maila w `old_data`/`new_data` · `record_id` to uuid, a klucz jest tekstem; wyzwalacz daje wpis w tej samej transakcji, kto by nie pisał · odrzucone: dodatkowe uuid w tabeli, zmiana typu `record_id` (wspólna tabela), zapis wpisu z kodu po zapisie.
- 20.12.2026 · role panelu zmieniają w `email_templates` tylko kolumny z tekstem; klucz, datę i autora zmiany stempluje wyzwalacz · zmiany nie da się podpisać cudzym kontem · odrzucone: `updated_by` brane z żądania.
- 20.12.2026 · blok kroków to `steps = {eyebrow, title, items[{title, text}]}`, a `body` dzieli linia `---` na tekst nad kartą i tekst na końcu maila · blok ma własny nagłówek, a mail ma tekst w dwóch miejscach; kolumny uzgodnione z tj wystarczają · odrzucone: dodatkowe kolumny.
- 20.12.2026 · listę zmiennych sprawdza kod, nie baza · jedna lista w jednym miejscu; przy renderze nieznana zmienna znika, zamiast zostawić klamrę · odrzucone: CHECK w bazie z kopią listy.
- 20.12.2026 · temat w seedzie „Inquiry received”: `{country}, {dates}: your inquiry is with us` · na canvasie jest „Iceland, August”, a zmiennej na sam miesiąc nie ma na uzgodnionej liście · odrzucone: nowa zmienna `{month}`.
- 20.12.2026 · mail automatyczny oznacza kolumna `messages.automatic` (boolean) · warunek „nie automatyczny” działa też dla wierszy z pustym `drafted_by`, a CHECK pilnuje, że to mail wychodzący bez autora · odrzucone: nowa wartość `drafted_by = 'system'` (warunek „różne od system” gubi wiersze z NULL).
- 20.12.2026 · prawdziwe id maila trafia do nowej `messages.email_message_id`; stare `thread_key` zostają, nowych dla e-maili nie zapisujemy · stare odpowiedzi klientów cytują nasze dawne id w `References`, więc dalej pomagają w dopasowaniu · odrzucone: nadpisywanie `thread_key`, backfill na produkcji.
- 20.12.2026 · załączniki wiadomości zapisane w istniejącej `messages.media` · kolumna jest od tego, jest pusta na produkcji i czyta się razem z wiadomością · odrzucone: nowa tabela (kolejna powierzchnia RLS bez potrzebnej tu integralności).
- 20.12.2026 · bucket `message-attachments` nie ma żadnego dostępu z przeglądarki, także dla ról panelu; pliki idą tylko przez podpisane adresy wydane przez serwer po sprawdzeniu roli · ostrzejszy z dwóch wariantów · odrzucone: polityki bucketu dla ról panelu.
- 20.12.2026 · limit 25 MiB (26 214 400 B) na plik w buckecie i na sumę plików wiadomości · po base64 to ok. 35 MB, poniżej limitu Resend (40 MB) · odrzucone: limit równy limitowi Resend.
- 20.12.2026 · nie wysyłamy własnego nagłówka `Message-ID`; po wysyłce prawdziwe id czytamy z Resend i zapisujemy, a gdy Resend jeszcze go nie ma — wiersz zostaje bez id i dociągamy je przy następnej odpowiedzi (najwyżej 3 zapytania na odpowiedź) · Resend i tak podmienia nasz nagłówek, więc zgadnięte id psuło wątek · odrzucone: czekanie z zapisem wiadomości na id; uzupełnianie starych wiadomości na produkcji.
- 20.12.2026 · do łańcucha wątku należą maile z tym samym tematem (bez „Re:”); `References` przycięte do 12 pozycji: pierwszy mail wątku i najnowsze · mail o innym temacie jest u klienta osobnym wątkiem; długi łańcuch nie może rosnąć bez końca · odrzucone: łańcuch ze wszystkich maili zapytania.
- 20.12.2026 · odpowiedź z innego adresu dopasowujemy po id tylko dla wiadomości, których prawdziwe id już znamy · starych id nie da się odtworzyć bez uzupełniania produkcji; takie maile dalej trafiają po adresie nadawcy · odrzucone: backfill.
- 20.12.2026 · podpis usuwamy tylko z samego końca listu i tylko gdy to „Tymon”, „FjordAnglers” albo oba (po „Best,” lub w osobnych liniach); w `messages` zostaje tekst tak, jak go wpisano · imię ma być raz, a historia rozmowy ma pokazywać, co napisano · odrzucone: szukanie podpisu w całej treści.
- 20.12.2026 · maile bez webfontów: nagłówki Georgia, tekst Arial · klienty pocztowe nie ładują fontów ze strony, a zapasowy krój ma wyglądać dobrze wszędzie · odrzucone: `@font-face` (działa tylko w Apple Mail).
- 20.12.2026 · przycisk w mailach `#D9703F`, zgodnie ze STYLE §1 · jedna paleta ze stroną · odrzucone: jaśniejszy pomarańcz z canvasa.
- 20.12.2026 · mail z linkiem do zaliczki nie podaje procentu, tylko kwotę · procent był liczony w szablonie z danych, których mail nie dostaje wiarygodnie (zamyka wpis FA-1.09 w deferred) · odrzucone: przekazywanie procentu.
- 20.12.2026 · w mailu SLA nazwisko klienta jest linkiem do zapytania, bez osobnej kolumny „Link” · tabela mieści się na telefonie · odrzucone: czwarta kolumna.
- 20.12.2026 · `{dates}` dla trzech i więcej dni z rzędu to zakres „12–15 August 2027”, daty nie-ISO idą tak, jak je wpisano · czytelny temat maila · odrzucone: wypisywanie każdego dnia.
- 20.12.2026 · zapis tekstu z panelu idzie klientem serwisowym z jawnym `updated_by` po `requireStaff()` · panel i tak sprawdza rolę na serwerze, a wyzwalacz przyjmuje autora tylko od roli serwisowej · odrzucone: zapis sesją użytkownika.
- 20.12.2026 · podgląd i test maila: panel pyta stronę (`POST /api/email-preview`, sekret `PANEL_SITE_SECRET`), w zapytaniu jest id zalogowanej osoby, nigdy adres; strona sama sprawdza rolę tego konta i bierze jego adres · szablony są w `apps/web`, więc podgląd to ten sam render co wysyłka; z dwóch wariantów ostrzejszy · odrzucone: adres odbiorcy w zapytaniu; kopia szablonów w panelu.
- 20.12.2026 · mail testowy ma temat z przedrostkiem `[Test] ` · w skrzynce nie pomyli się z prawdziwym · odrzucone: temat bez oznaczenia.
- 20.12.2026 · które bloki ma mail (kroki, przycisk), ustala kod; formularz i wiersz w bazie zmieniają tylko teksty · wiersz zapisany z pominięciem panelu nie zdejmie kroków ani przycisku · odrzucone: bloki sterowane z bazy.
- 20.12.2026 · typ załącznika wynika z rozszerzenia nazwy i z pierwszych bajtów pliku, nie z tego, co poda przeglądarka; nazwa jest czyszczona do liter, cyfr, spacji i `. _ - ( )` · plik o zmienionym rozszerzeniu nie przejdzie; nazwa trafia do maila · odrzucone: zaufanie do `Content-Type` z przeglądarki.
- 20.12.2026 · najwyżej 10 plików na wiadomość, link do pobrania ważny 60 s · prompt mówi o krótkim życiu linku; limit liczby chroni przed zapchaniem wysyłki · odrzucone: dłuższy link.
- 20.12.2026 · nowy wątek z panelu wymaga wpisania tematu · bez tematu poszedłby domyślny „Your trip with FjordAnglers” · odrzucone: pusty temat.
- 20.12.2026 · skrypt eksportu maili uruchamia vitest z własną konfiguracją (`pnpm --filter @fa/web emails:export`) · w repo nie ma innego narzędzia do uruchamiania TSX, a nowej zależności nie dodajemy · odrzucone: `tsx` jako nowa zależność.
- 20.12.2026 · test z prawdziwym magazynem plików loguje się przez nowy pomocnik `@fa/db/testing/seed-session` · `@supabase/*` wolno importować tylko w `packages/db` · odrzucone: dopisanie testu do listy wyjątków lintera.
- 20.12.2026 · zrzuty maili w `docs/design/email-2026-12/screenshots/` w zwykłej gęstości pikseli (600 i 375 px szerokości) · 22 pliki ważą 4,7 MB zamiast 14 MB · odrzucone: zrzuty w podwójnej gęstości.
- 2026-12-23: zamknięte (tj). PR #292 i #293 na produkcji od 20.12. Niesprawdzone przy zamknięciu: zrzut całej rozmowy w jednym wątku Gmaila i Apple Mail.
