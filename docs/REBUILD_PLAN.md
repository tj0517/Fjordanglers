# FjordAnglers — plan przebudowy architektury, schematu i panelu admina

**Wersja 2 · 31 sierpnia 2026** — v1 (architektura + schemat) rozszerzona o warstwę pomiarową i przebudowę panelu admina pod wszystkie metryki z tablicy FigJam.

Źródła: audyt aplikacji (`claude/rebuild-audit-app-aug-2026.md`), audyt bazy (`claude/rebuild-audit-db-aug-2026.md`), tablica FigJam `4AJ1JFSfj0tQcKDiVTKvsY` (audyt 25 VIII 2026), Notion „Fjordanglers – Plan Q4 2026" + 5 projektów, `head/05-brand-identity-and-metrics.md`, notatki planu finansowego i audytu Google Ads.

Ustalenia wejściowe: fundament to **model agencyjny** (zapytanie → kwalifikacja AI → oferta FA → depozyt na konto FA → prowizja), kod w **monorepo** (`packages/db` + `packages/core` + `apps/web` + `apps/admin`), **dashboard przewodnika zostaje** w odchudzonej formie, **wszystkie metryki mają być w panelu admina**.

---

## 0. Co zmienia wersja 2

v1 odpowiadała na pytanie „jak posprzątać kod i schemat". Po audycie metryk widać, że to za mało: **osiem z dwudziestu pięciu metryk z tablicy to metryki czasu i przejść**, a w bazie nie ma zapisu tego, *kiedy co się stało*. Nie da się ich policzyć wstecz — czasu do oferty za wrzesień nie odtworzysz w listopadzie. Stąd trzy zmiany:

1. **Rejestrator zdarzeń wchodzi wcześnie** — do etapu 1, jako zapis bez interfejsu, zanim powstanie cokolwiek, co go czyta. Historia zaczyna się narastać od pierwszego dnia przebudowy, nie od jej końca.
2. **Warstwa pomiarowa jest osobnym etapem** (5), a nie funkcją dopisaną do ekranów. Jedno miejsce z definicjami metryk, widoki liczone nocą, snapshoty dla danych spoza bazy.
3. **Panel admina dostaje własny etap** (6) z siedmioma ekranami, z czego dwa są nowe (`destinations`, `quality`), a `/admin` przestaje być listą kafelków i staje się ekranem cotygodniowego przeglądu — czyli zadaniem #24 z tablicy, tylko wykonanym raz, w kodzie, zamiast co tydzień w Excelu.

Reszta v1 (monorepo, wycięcie martwego kodu, rozbicie `inquiries`) zostaje bez zmian merytorycznych; zmienia się numeracja etapów.

---

## 1. Diagnoza w skrócie

Repo ma jeden zdrowy kręgosłup — `guides → experience_pages (+options) → inquiries → lead_messages / unmatched_messages` — obudowany dwiema warstwami gruzu. Pierwsza to schemat „marketplace" z kwietnia (`bookings` z 58 kolumnami, `payments`, `booking_messages`, sześć tabel kalendarza, `audit_log`, PostGIS), do którego kod już się nie odwołuje albo odwołuje wyłącznie z martwych modułów. Druga to dryf: tabele i kolumny robione w dashboardzie bez migracji (`inquiry_trip_details`, `guide_unavailable_dates`), typy Supabase z 28 maja, `as any` w 31 plikach, ~10 tys. linii nieimportowanego kodu. Do tego brak autoryzacji w server actions i kilka złamanych ścieżek na produkcji.

Do celów pomiarowych dochodzi trzecia luka: **system rejestruje stany, nie zdarzenia**. Wie, że zapytanie ma status `deposit_paid`, nie wie, kiedy przeszło przez `offer_sent`, kto je popchnął ani ile razy ktoś musiał w nie kliknąć. Pięć z dziesięciu statusów ustawia dziś człowiek ręcznie, więc nawet stan bywa niezgodny z rzeczywistością (`status` i `offer_sent_at` rutynowo się rozjeżdżają).

Werdykt bez zmian: **nie od zera**. Rdzeń domeny jest dobry i ma w sobie historię biznesową, której nie da się odtworzyć.

---

## 2. Co panel ma odpowiadać

Tablica FigJam definiuje dziesięć sekcji, każdą z pytaniem „po co", metryką i celem. Panel admina ma być miejscem, w którym na każde z tych pytań pada liczba — nie po to, żeby ładnie wyglądało, tylko dlatego, że zadanie #24 przewiduje **cotygodniowy przegląd od 1 IX**, a przegląd bez jednego źródła prawdy zamienia się w godzinę składania Excela.

| Sekcja | Pytanie | Cel z tablicy |
|---|---|---|
| Finances | Czy rok się spina? | 80 000 PLN prowizji do 31 XII 2026 (23 000 jest); 16 bookingów/mies. przy dzisiejszych ~13 |
| Marketing | Czy popyt jest tani? | 50–54 qualified requests/mies.; ~7 USD za request; < 24 USD za booking (< 10% opłaty) |
| Request Management | Czy popyt zamienia się w podaż? | 30% konwersji request → booking |
| Guide Partner Mgmt | Czy przewodnicy nadążają? | Czas do oferty < 3 dni (otwarte: 24 h dla 30% konwersji); pokrycie 90%; negatywne < 5% wyjazdów przewodnika |
| Platform / Tech | Czy rośniemy bez dokładania godzin? | ≤ 2 ręczne dotknięcia na booking; system przewodników live; intake + oferty z systemu |
| New Destinations | Czy zima ma co sprzedawać? | 3 zimowe destynacje live do **30 IX**; min. 3 aktywnych przewodników na destynację; < 6 tygodni od kontaktu do live |
| Trust & Safety | Czy klienci wracają zadowoleni? | Mierzone **31 III 2027**, nie 31 XII: review rate 75%, 90% ocen 4+, < 5% incydentów, 20+ opinii |
| Branding | Czy wyglądamy jak firma, która przetrwa? | Style book wdrożony, nowa strona live, konwersja odwiedzający → zapytanie 3% |
| Brand Partnerships | Czy da się rosnąć bez ad spendu? | 20 pitchy, 2 podpisane, 1 zrealizowane — tylko jeśli zima idzie zgodnie z planem (bramka 15 X) |
| Legal | Czy to jest legalne? | Binarnie: spółka, audyt prawny, umowy, przeszłość, model depozytowy |

Cztery definicje trzeba przesądzić **zanim** cokolwiek liczymy, bo dziś każda liczba w Google Ads, w Notion i w panelu znaczy co innego:

- **Booking** = zapłacony depozyt (`payments.kind='deposit' AND status='paid'`), datowany `paid_at`. Nie „oferta wysłana", nie „status przestawiony ręcznie". Prowizję inkasujecie przy depozycie, więc to jedyny twardy moment.
- **Qualified request** = zapisane pole `inquiries.qualified`, ustawiane przez agenta (`priority ≠ not_viable` + obsługiwany kraj) z możliwością ręcznej korekty. Nigdy liczone w locie — zmiana promptu nie może przesuwać historii. 39 starszych wierszy bez klasyfikacji oznaczamy jako `unknown` i wykluczamy z zakresu.
- **Live destination** = definicja z tablicy: ≥ 3 przewodników ze statusem `active`, materiały wgrane, opublikowana oferta. Trzy warunki sprawdzalne zapytaniem, nie ocena.
- **Waluta** — cel w PLN, deale w EUR, ads w PLN, ekonomia jednostkowa na tablicy w USD. Zasada: kwota w centach + waluta + **kurs zamrożony w momencie zdarzenia**; przeliczenie na PLN wyłącznie w prezentacji.

---

## 3. Docelowa architektura

### 3.1 Układ monorepo

```
fjordanglers/
├── apps/
│   ├── web/                # fjordanglers.com — strona publiczna, strony tokenowe, portal przewodnika, webhooki
│   │   └── src/app/
│   │       ├── (marketing)/   # /, /trips, /experiences/[slug], /guides, /guides/[slug], /about, /blog, /legal/*, /lp/[slug]
│   │       ├── (angler)/      # /offers/[token], /reviews/[token], /inquiry/[id]/confirmed
│   │       ├── (guide)/       # /login, /dashboard/* (przypisania, kalendarz, zdjęcia, profil)
│   │       └── api/           # /api/inquiries, /api/webhooks/{stripe,resend,whatsapp}
│   └── admin/              # admin.fjordanglers.com — CRM, back-office, WSZYSTKIE metryki
│       └── src/app/
│           ├── (review)/      # / — przegląd tygodniowy
│           ├── (crm)/         # /inquiries, /inquiries/[id], /unmatched
│           ├── (analytics)/   # /pipeline, /finances, /ads, /quality
│           ├── (supply)/      # /destinations, /guides, /applications, /forms
│           ├── (content)/     # /experiences, /photos
│           └── api/cron/      # sync-google-ads, sync-ga4, refresh-metrics, fx-rates
├── packages/
│   ├── db/                 # jedyne miejsce, które zna Supabase: migracje, typy, klienci, zod
│   ├── core/               # domena: repozytoria, use-case'y, guardy, maszyna stanów, rejestrator zdarzeń
│   │   ├── auth/  inquiries/  offers/  payments/  messaging/  agent/
│   │   ├── guides/  experiences/  destinations/  quality/
│   │   ├── events/            # emitEvent(), typy zdarzeń, aktorzy
│   │   └── metrics/           # KATALOG DEFINICJI — jedno miejsce, w którym metryka ma formułę
│   ├── ui/                 # tokeny marki, prymitywy, preset Tailwind, komponenty wykresów
│   └── config/             # eslint, tsconfig, prettier
├── services/
│   └── whatsapp-bridge/    # bez zmian na start; docelowo do wygaszenia
└── CLAUDE.md               # przepisany pod rzeczywistość
```

### 3.2 Zasady warstwy danych

Aplikacje nigdy nie wołają Supabase bezpośrednio. `apps/*` importują wyłącznie z `@fa/core`. Reguła egzekwowana ESLintem: `@supabase/*` tylko w `packages/db`, `.from(` tylko w `packages/core`.

Każdy use-case mutujący dane zaczyna się od guarda (`requireAdmin()` / `requireGuide()` / `requireToken()`), dopiero potem repozytorium dostaje klienta service-role. Server actions w `apps/*` to jednolinijkowe wrappery. Autoryzacja siedzi przy danych, nie w layoucie — dziś 28 akcji w `inquiries.ts` zapisuje bez żadnego sprawdzenia, kto woła.

**Każda mutacja domenowa emituje zdarzenie.** To nie jest opcjonalny dodatek do repozytorium, tylko jego część: `transition()`, `assignGuide()`, `sendOffer()`, `recordPayment()` zapisują zmianę i zdarzenie w jednej transakcji. Jeśli zdarzenie da się pominąć, prędzej czy później zostanie pominięte i metryka skłamie.

Typy generowane w CI z migracji, `as any` zakazane lintem w `packages/core`.

### 3.3 Maszyna stanów zapytania

Dziesięć statusów zostaje (to Wasz język operacyjny), ale przejścia przestają być dowolne. `packages/core/inquiries/state.ts` definiuje dozwolone przejścia; każde idzie przez `transition(inquiryId, to, { actor, reason })` — niezależnie od tego, czy wywołał je webhook, agent, czy człowiek w `StatusChanger`. `stage_reached` przestaje być drugą prawdą utrzymywaną triggerem i staje się cache'em liczonym ze zdarzeń.

```
pending ─▶ in_negotiation ─▶ waiting_for_guide_offer ─▶ offer_sent ─▶ waiting_for_deposit ─▶ deposit_sent ─▶ deposit_paid ─▶ completed
   └──────────┴──────────────────┴──────────────────────┴─────────────┴──────────────────────┴───────────────┴──▶ lost | cancelled
```

---

## 4. Warstwa pomiarowa

Cztery elementy, każdy z jasną rolą. Zasada nadrzędna: **to, co da się wyliczyć ze zdarzeń, liczy się ze zdarzeń; to, czego nie ma w bazie, wchodzi snapshotem; nic nie jest wpisywane ręcznie dwa razy.**

### 4.1 Rejestrator zdarzeń — `inquiry_events`

Kręgosłup wszystkiego, co dotyczy czasu, lejka i pracy własnej.

```sql
inquiry_events (
  id           UUID PRIMARY KEY,
  inquiry_id   UUID NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,                    -- katalog: załącznik C
  from_status  TEXT, to_status TEXT,             -- tylko dla type='status.changed'
  actor_kind   TEXT NOT NULL CHECK (actor_kind IN ('admin','guide','system','agent','angler')),
  actor_id     TEXT,                             -- uid admina, id przewodnika, null dla system/agent
  payload      JSONB NOT NULL DEFAULT '{}',
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON inquiry_events (inquiry_id, occurred_at);
CREATE INDEX ON inquiry_events (type, occurred_at DESC);
CREATE INDEX ON inquiry_events (actor_kind, actor_id, occurred_at DESC);
```

Tabela jest **append-only** — brak UPDATE i DELETE w politykach. `occurred_at` jest osobno od `created_at`, żeby dało się wprowadzić zdarzenie historyczne (np. import) bez fałszowania momentu zapisu.

Kluczowa definicja: **ręczne dotknięcie** = zdarzenie z `actor_kind='admin'` o typie z listy „akcji" (wysłanie wiadomości, zmiana statusu, przypisanie przewodnika, edycja oferty, wysłanie linku do depozytu). Odczyty i wejścia na stronę nie są dotknięciem. Metryka M11 to liczba takich zdarzeń na zapytanie zakończone depozytem.

### 4.2 Snapshoty — `metric_snapshots`

Dla wszystkiego, czego baza nie zna: GA4, Instagram, liczniki z Notion, wpisy ręczne.

```sql
metric_snapshots (
  id           UUID PRIMARY KEY,
  metric_key   TEXT NOT NULL,                    -- 'ga4.sessions', 'ga4.new_users', 'ig.followers', 'brands.pitched'
  period_start DATE NOT NULL,
  period_end   DATE NOT NULL,
  granularity  TEXT NOT NULL CHECK (granularity IN ('day','week','month')),
  value        NUMERIC NOT NULL,
  unit         TEXT,                             -- 'count','seconds','ratio','pln'
  source       TEXT NOT NULL CHECK (source IN ('ga4','manual','instagram','google_ads','notion')),
  captured_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  note         TEXT,
  UNIQUE (metric_key, period_start, granularity, source)
);
```

`UNIQUE` pozwala na idempotentny upsert z crona — powtórzone pobranie tego samego dnia nadpisuje, nie duplikuje. Wpisy ręczne (`source='manual'`) mają w panelu jeden mały formularz; nie budujemy pod nie osobnego modułu.

### 4.3 Kursy walut — `fx_rates`

```sql
fx_rates (date DATE, base TEXT, quote TEXT, rate NUMERIC, PRIMARY KEY (date, base, quote));
```

Codzienny cron z NBP albo ECB. `deals` zamraża `fx_rate_pln` w momencie rozpoznania prowizji — dzięki temu suma narastająca do 80 000 PLN nie zmienia się przy każdym ruchu kursu, co przy celu rocznym w innej walucie niż przychód jest warunkiem tego, żeby licznik w ogóle miał sens. Dziś `finance_settings` trzyma jeden kurs jako pojedynczą wartość, więc historia przelicza się wstecz.

### 4.4 Widoki — liczone nocą, czytane natychmiast

Panel nie liczy metryk w TypeScripcie przy każdym wejściu. Sześć widoków materializowanych, odświeżanych cronem o 5:00 (przed przeglądem, po nocnym syncu Ads i GA4):

| Widok | Ziarno | Co zawiera |
|---|---|---|
| `mv_inquiry_facts` | zapytanie | wszystkie znaczniki czasu wyliczone ze zdarzeń (utworzenie, kompletny brief, przypisanie, oferta przewodnika, wysyłka oferty, depozyt, zakończenie), długości odcinków, liczba ręcznych dotknięć, kanał, qualified, destynacja, przewodnik |
| `mv_weekly_metrics` | tydzień × metryka | wszystkie metryki tygodniowe w jednej długiej tabeli (`week_start, metric_key, value`) — jedno źródło dla przeglądu i wykresów |
| `mv_monthly_cohorts` | miesiąc zapytania | liczba zapytań, ile zbookowało w 30/60/90 dniach i ostatecznie, przychód kohorty, koszt kohorty |
| `mv_guide_performance` | przewodnik | mediana czasu do oferty, liczba wyjazdów, odsetek negatywnych opinii, wskaźnik akceptacji przypisań, aktywność |
| `mv_destination_status` | destynacja | liczba aktywnych przewodników, opublikowane oferty, materiały, wynik trzech warunków live, tygodnie od pierwszego kontaktu |
| `mv_channel_costs` | tydzień × kampania | wydatek, zapytania, qualified, bookingi, koszt per qualified, koszt per booking |

`mv_inquiry_facts` jest tu bazą dla pozostałych — jedna definicja „kiedy zaczyna się zegar czasu do oferty" obowiązuje wszędzie.

### 4.5 Katalog definicji — `packages/core/metrics`

Jeden plik na rodzinę metryk, w każdym: klucz, nazwa PL/EN, jednostka, formuła (SQL albo funkcja na widoku), cel, źródło, właściciel sekcji z tablicy. Panel, ewentualny raport tygodniowy na maila i każdy przyszły eksport czytają stąd. Bez tego za trzy miesiące „konwersja" na `/admin/pipeline` i „konwersja" w podsumowaniu miesiąca będą dwiema różnymi liczbami — co jest dokładnie tym, co dziś robi Google Ads, licząc jedno zdarzenie trzema akcjami konwersji i zawyżając wynik ~2,7×.

---

## 5. Docelowy schemat bazy

Konwencje: kwoty jako `INTEGER` w centach + `currency`, `created_at`/`updated_at` wszędzie, FK z jawnym `ON DELETE`, RLS i polityka na każdej tabeli, bez prefiksów `offer_*` upchanych na cudzej tabeli.

### 5.1 Rdzeń domeny (z v1, bez zmian)

```sql
inquiries (
  id, created_at, updated_at,
  customer_id           → customers.id,
  experience_id         → experiences.id (nullable),
  destination_id        → destinations.id,
  guide_id              → guides.id,                    -- z wyprawy, denormalizacja
  assigned_guide_id     → guides.id, assigned_at, guide_acceptance, guide_offer_eta,
  angler_name, angler_email, angler_phone, angler_country,
  requested_dates DATE[], party_size, trip_length, message,
  source ('web_form'|'ads_landing'|'manual'|'email'|'whatsapp'), gclid, utm JSONB,
  trip_country, trip_type, priority,                    -- klasyfikacja agenta
  qualified BOOLEAN, qualified_reason TEXT, qualified_set_by TEXT,
  brief JSONB, brief_completed_at,                      -- dawne inquiry_trip_details
  trip_start_date, trip_end_date,
  agent_status, agent_round, email_thread_message_id,
  status, stage_reached, lost_reason, next_action, last_contact_at,
  internal_notes
)

offers   (id, inquiry_id, version, status, token UNIQUE, token_expires_at, sent_at,
          accepted_at, declined_at, total_cents, deposit_cents, currency,
          options JSONB, selected_option_id, trip_plan, notes, inclusions JSONB,
          what_to_bring JSONB, questions JSONB, answers JSONB, license_heading,
          license_info, refund_reason, location, location_lat, location_lng,
          location_zoom, location_geojson JSONB, photos JSONB, schedule JSONB)

payments (id, inquiry_id, offer_id, kind ('deposit'|'balance'|'refund'),
          provider, provider_session_id, provider_payment_intent_id,
          amount_cents, currency, status, paid_at, metadata JSONB)

deals    (inquiry_id PK, offer_id, total_cents, commission_cents, currency,
          fx_rate_pln, recognized_at, closed_at, notes)
```

### 5.2 Nowe tabele pod pomiar

```sql
-- Tożsamość klienta: bez niej nie ma metryki powracających (M4)
customers (id, email_normalized UNIQUE, name, phone, country,
           first_inquiry_at, created_at)

-- Destynacje jako byt, nie tekst w kolumnie country (M18–M20)
destinations (id, slug, name, country, region,
              season ('winter'|'summer'|'all'),
              status ('planned'|'building'|'live'|'paused'),
              first_contact_at, target_live_at, live_at, created_at)

guide_destinations (guide_id, destination_id,
                    status ('candidate'|'vetted'|'active'),
                    vetted_at, PRIMARY KEY (guide_id, destination_id))

-- Binarki prawne i brandingowe na jednym ekranie (M21–M22)
checklist_items (id, group_key ('legal'|'branding'|'compliance'), key, label,
                 done BOOLEAN, done_at, reviewed_at, note, sort_order)

-- Incydenty: reklamacje, zwroty, sprawy bezpieczeństwa (M16)
incidents (id, inquiry_id, kind ('complaint'|'refund'|'safety'), severity,
           description, opened_at, resolved_at, created_by)

inquiry_events   -- §4.1
metric_snapshots -- §4.2
fx_rates         -- §4.3
```

### 5.3 Zmiany w istniejących tabelach

`experiences` (po rename z `experience_pages`) dostaje `destination_id` i `max_guests`. `guides` traci Stripe Connect, IBAN-y, `calendar_disabled`/`calendar_mode`, `average_rating`/`total_reviews` (liczone z `reviews`); dostaje `season_from`/`season_to`. `guide_unavailable_dates` staje się `guide_blocked_dates(guide_id, date_from, date_to, reason)` — zakresy zamiast wiersza na dzień, co jest jednocześnie warunkiem policzenia pokrycia (M13). `lead_messages` → `messages` + `external_id UNIQUE` (deduplikacja obu ścieżek wejścia) + `thread_id`. `leads` → `guide_applications` z `first_contact_at`. `ad_campaign_defs` dostaje `destination_id`, żeby koszt per destynacja nie był hardkodowany. `reviews` dostaje jawny `guide_id` i `inquiry_id`.

### 5.4 Do skasowania

Po `pg_dump` i eksporcie `guide_submissions` do JSON w `packages/db/archive/`: `bookings`, `booking_messages`, stary `payments`, `guide_calendars`, `calendar_blocked_dates`, `calendar_experiences`, `experience_availability_config`, `experience_blocked_dates`, `guide_weekly_schedules`, `audit_log`, `experience_images`, `guide_images`, `guide_accommodations`, `experience_accommodations`, `inquiry_messages`, `guide_submissions`, `inquiry_trip_details` (po przeniesieniu do `brief`), legacy `experiences`. Funkcje `search_trips_near`, `get_licenses_for_point`, `import_license_zone` i rozszerzenie PostGIS. Enumy `booking_status`, `payment_status`, `trip_inquiry_status`.

---

## 6. Panel admina — siedem ekranów

Zasada układu: **jeden ekran na jedno pytanie biznesowe**, a nie jeden ekran na jedną tabelę. Każda liczba na każdym ekranie ma klucz z katalogu `packages/core/metrics` i klikalne przejście do listy rekordów, z których powstała — metryka bez możliwości zejścia do wierszy jest nieweryfikowalna i po pierwszym zaskoczeniu przestaje być używana.

### 6.1 `/` — Przegląd tygodniowy (nowy kształt `/admin`)

To jest zadanie #24 zamienione w ekran. Selektor tygodnia (pon–niedz), domyślnie ostatni zamknięty.

**Górny pas — cztery liczby roku.** Prowizja narastająco do 80 000 PLN z paskiem postępu i linią potrzebnego tempa; pod spodem druga linia: ile z tego dotyczy wyjazdów kończących się po 31 XII (bo sekcja Trust & Safety sama zauważa, że zimę bookuje się X–XII, a realizuje I–III — to jest gotówka zainkasowana, ale usługa niewykonana). Bookingi w miesiącu vs 16. Qualified requests w tygodniu vs 12–13. Koszt akwizycji jako % opłaty vs 10%.

**Środek — cztery wykresy tygodniowe** (13 tygodni): bookingi, qualified requests, koszt per qualified request, mediana czasu do oferty. Każdy z linią celu.

**Dół — kolejki do działania**, czyli to, po co się na ten ekran wchodzi w środku tygodnia: zapytania bez przypisanego przewodnika, zapytania z ofertą starszą niż 3 dni bez odpowiedzi, nieprzypisane wiadomości przychodzące, oferty wygasające w ciągu 48 h, destynacje z brakującym warunkiem live. Każda pozycja to link do rekordu.

**Pasek binarek** — pięć pozycji prawnych i dwie brandingowe z datą ostatniego przeglądu.

### 6.2 `/pipeline` — lejek, konwersja, czasy

Lejek od ruchu do depozytu: sesje (GA4) → zapytania → qualified → oferta wysłana → depozyt zapłacony, z konwersją między każdą parą i z możliwością filtrowania po kraju, kanale i destynacji.

**Kohorty konwersji** — tabela miesięcy zapytań z kolumnami „zbookowało w 30 / 60 / 90 dniach / ostatecznie". To jest najważniejszy pojedynczy widok w całym panelu i jednocześnie ten, którego dziś nie ma: naiwne „bookingi w tym miesiącu ÷ zapytania w tym miesiącu" kłamie, bo Wasze własne dane pokazują, że wygrane mają 60+ dni wyprzedzenia (20 zapytań z wyprzedzeniem 60+ dni → 3 wygrane; 10 zapytań z wyprzedzeniem ≤ 7 dni → 0 wygranych). Bez kohort nie da się odpowiedzieć, czy wrześniowa reklama się zwróciła.

**Czasy** — mediana i rozkład (nie średnia; jeden wyjazd czekający miesiąc niszczy średnią) w trzech odcinkach: zapytanie → kompletny brief, brief → oferta przewodnika, oferta przewodnika → wysyłka do klienta. Rozbicie pokazuje, czy stoi na Was, czy na przewodniku — z audytu Ads wiadomo, że ~1/4 przegranych to brak przewodnika lub zbyt wolna odpowiedź.

**Praca własna** — ręczne dotknięcia per booking (rozkład, nie średnia) i zapytania na foundera na tydzień.

**Pokrycie** — odsetek zapytań, dla których w momencie wpłynięcia istniał co najmniej jeden dostępny przewodnik w tej destynacji, plus lista braków.

### 6.3 `/finances` — pieniądze

Miesięczny P&L (przychód z `deals`, koszty z `ad_campaigns` + `fixed_costs` + `manual_cost_entries`), prowizja narastająco, koszt akwizycji jako % opłaty, ROAS per destynacja, otwarte deale w pipeline, powracający klienci. Wszystko w PLN po kursie zamrożonym, z przełącznikiem na EUR.

Jedna rzecz, której dziś nie ma, a która jest sednem pytania „czy 20% to nadal właściwa liczba" z tablicy: **marża per destynacja i per typ wyjazdu** — prowizja minus przypisany koszt reklamy, w rozbiciu na Islandię/NZ i day trip / multi-day. To jest liczba, która przesądza o alokacji budżetu na zimę.

### 6.4 `/ads` — skuteczność kanałów

Wydatek, zapytania, qualified, bookingi, koszt per qualified, koszt per booking — per kampania, tydzień i destynacja. **Koszt liczony z `ad_campaigns.spend` i własnej liczby zapytań, nigdy z kolumny konwersji Google Ads** — trzy akcje konwersji liczą to samo zdarzenie i zawyżają ~2,7×. Ekran ma to mówić wprost w stopce, żeby za pół roku nikt nie „poprawił" liczby na tę z panelu Google.

Warunkiem sensu tego ekranu jest atrybucja: `gclid` jest łapany, ale UTM-ów nie ma, a leady z `/plan-your-trip` w ogóle nie trafiają do bazy. Jedno i drugie naprawia etap 0.

### 6.5 `/guides` i `/guides/[id]` — przewodnicy

Lista z kolumnami, które realnie oceniają współpracę: mediana czasu do oferty, wskaźnik akceptacji przypisań, liczba wyjazdów, odsetek negatywnych opinii **jako procent wyjazdów tego przewodnika** (nie liczba bezwzględna — przewodnik z 20 wyjazdami i jedną skargą jest lepszy niż ten z trzema wyjazdami i jedną skargą), destynacje, status weryfikacji, dostępność w najbliższych 60 dniach.

Karta przewodnika to te same liczby w czasie plus historia zapytań. Razem daje to „guide performance review" z lewej strony tablicy bez budowania osobnego modułu.

### 6.6 `/destinations` — NOWY

Najpilniejszy ekran w całym planie, bo dotyczy jedynego celu z datą 30 IX. Lista destynacji z **checklistą czterech warunków live** (definicja w §7.5, FA-A.41) i wyraźnym zaznaczeniem, czego brakuje. Metryka i lista zadań to ten sam widok — nie ma sensu osobno liczyć „ile destynacji jest live" i osobno prowadzić listy tego, co zostało do zrobienia.

Do tego: przewodnicy na destynację, tygodnie od pierwszego kontaktu do live (mediana i per destynacja), popyt bez podaży — czyli zapytania o kraje, których nie obsługujecie, posortowane malejąco. To ostatnie jest darmową listą kandydatów na kolejne destynacje; dziś te dane leżą w `trip_country` i nikt na nie nie patrzy.

### 6.7 `/quality` — NOWY

Review rate, rozkład ocen, odsetek wyjazdów z incydentem, lista incydentów, opinie do zebrania. **Z jawnym oknem sezonowym**, nie „ostatnie 30 dni" — tablica mówi wprost, żeby mierzyć to na koniec sezonu zimowego 31 III 2027, bo zimowe wyjazdy bookuje się X–XII, a realizuje I–III, więc pomiar 31 XII zmierzyłby wyłącznie lato.

Mianownikiem jest liczba **zrealizowanych** wyjazdów, więc ekran jest tak wiarygodny, jak `trip_end_date`. Dopóki „zrealizowany" wynika z ręcznego przestawienia statusu, ta sekcja pokazuje przybliżenie i ma to komunikować.

### 6.8 Ekrany operacyjne bez zmian koncepcyjnych

`/inquiries` (+ `[id]`, `/unmatched`), `/experiences`, `/applications`, `/forms`, `/photos` — zostają, przechodzą na wspólną warstwę danych, dostają guardy i tracą martwe komponenty (`InquiryActionPanel`, `AssignGuidePanel`, `OfferBuilderModal`, `SendDepositButton`, `InquiriesFilters`). Karta zapytania dostaje jedno nowe: **oś czasu zdarzeń** — to samo `inquiry_events`, które zasila metryki, czytane po jednym zapytaniu. Zero dodatkowej pracy, a rozwiązuje codzienne „co się z tym działo".

---

## 7. Katalog metryk

25 pozycji z tablicy i z `head/05-brand-identity-and-metrics.md`, każda z formułą, źródłem, ekranem i tym, czego brakuje dziś. Kolumna „etap" wskazuje, kiedy metryka staje się liczalna.

### 7.1 Pieniądze (sekcja Finances)

| # | Metryka | Definicja i formuła | Źródło | Ekran | Brakuje dziś | Etap |
|---|---|---|---|---|---|---|
| M1 | Prowizja zarobiona (PLN) | `SUM(deals.commission_cents × fx_rate_pln)` dla zapytań z zapłaconym depozytem, po `payments.paid_at` | `deals`, `payments`, `fx_rates` | Przegląd, Finanse | Rozdzielenia `offer_deposit_eur ?? deposit_amount ?? internal_commission_eur` na jedno pole; zamrożonego kursu | 4 |
| M2 | Bookingi na miesiąc | `COUNT(DISTINCT inquiry_id)` z `payments.kind='deposit' AND status='paid'` w okresie | `payments` | Przegląd, Pipeline | — (liczalne dziś w przybliżeniu) | 4 |
| M3 | Koszt akwizycji jako % opłaty | `spend_pln ÷ commission_pln` w okresie; cel < 10%, tj. ~24 USD/booking | `ad_campaigns`, `deals` | Przegląd, Finanse | Wspólnej waluty i okna czasowego | 5 |
| M4 | Powracający podróżni | Udział zapytań od `customer_id`, który ma wcześniejszy zapłacony depozyt | `customers`, `inquiries`, `payments` | Finanse | Tabeli `customers` i normalizacji e-maila | 4 |
| M4b | Marża per destynacja | `commission_pln − przypisany spend_pln`, per destynacja i typ wyjazdu | `deals`, `ad_campaigns`, `destinations` | Finanse | `ad_campaign_defs.destination_id` | 5 |

**Week, Finances, Ads (FA-A.40)** — jedna reguła dla trzech ekranów, `packages/core/src/money/`:

| Liczba | Definicja |
|---|---|
| Earned | zaliczka minus zwroty, które się liczą (`deposit_refunds` bez cofniętych i nieudanych), przeliczona raz po `deposit_eur_rate`; w dniu wpłaty (`deposit_paid_at`, czas warszawski), także gdy zwrot był później |
| Booking / Paid | opłacona zaliczka niezwrócona w całości |
| Costs | wydatki Google Ads z dnia, stałe opłaty z miesięcy, w których obowiązują (kurs z 1. dnia miesiąca), koszty jednorazowe z dnia, prowizje Stripe (`stripe_fees`) z dnia wpłaty albo wypłaty; PLN po `daily_rates` |
| Left | Earned − Costs |
| Ads vs earnings | wydatki na reklamy ÷ Earned z ostatnich 3 miesięcy; bez zarobku kreska |
| Behind / ahead by | Earned w roku minus cel × część roku, która minęła |
| Offers (Week) | zapytania, które w tygodniu pierwszy raz doszły do `offer_presented` albo dalej |
| Open offers | zaliczki zapytań w `awaiting_payment` bez wpłaty; poza Earned |
| Bookings from ads | rezerwacje z zapisanym `gclid` |
| Cost per booking | wydatki kraju ÷ rezerwacje kraju, osobno wszystkie i te z reklamy |

### 7.2 Popyt (Marketing + Request Management + north-star)

| # | Metryka | Definicja i formuła | Źródło | Ekran | Brakuje dziś | Etap |
|---|---|---|---|---|---|---|
| M5 | Qualified requests / mies. | `COUNT(*) WHERE qualified = true` po `created_at`; cel 50–54 | `inquiries` | Przegląd, Pipeline | Zapisanego pola `qualified` (dziś tylko `priority` z agenta) | 1 |
| M6 | Koszt per qualified request | `spend_pln(kanał) ÷ qualified(kanał)`; cel ~7 USD | `ad_campaigns`, `inquiries.utm/gclid` | Ads | UTM-ów; leadów z `/plan-your-trip` w bazie | 0–5 |
| M7 | Konwersja request → booking | **Kohortowo**: z zapytań miesiąca X ile ma zapłacony depozyt w 30/60/90 dniach i ostatecznie; cel 30% | `mv_monthly_cohorts` | Pipeline | Widoku kohortowego (dziś liczone okresowo, co kłamie przy 60+ dniach wyprzedzenia) | 5 |
| M8 | Konwersja odwiedzający → zapytanie | `inquiries ÷ sesje GA4`; cel 3% | `metric_snapshots` (GA4) | Pipeline | Pobierania z GA4 Data API | 5 |
| M9 | Ruch: nowi użytkownicy, czas na stronie | Bezpośrednio z GA4, tygodniowo | `metric_snapshots` (GA4) | Pipeline | j.w. | 5 |
| M9b | Zapytania na tydzień (north-star z repo) | To ta sama metryka co M5 w ziarnie tygodniowym — **ujednolicić nazewnictwo**, dziś dwa dokumenty firmowe mówią o tym samym dwoma językami | `inquiries` | Przegląd | Decyzji nazewniczej | 1 |

### 7.3 Operacja (Platform / Tech + Guide Partner Management)

| # | Metryka | Definicja i formuła | Źródło | Ekran | Brakuje dziś | Etap |
|---|---|---|---|---|---|---|
| M10 | Czas do oferty | Mediana `offer.sent − brief.completed`, rozbita na trzy odcinki; cel < 3 dni, otwarte 24 h | `inquiry_events` | Pipeline, Guides | Rejestratora zdarzeń i definicji „kompletnego briefu" | 1 |
| M11 | Ręczne dotknięcia per booking | `COUNT(events WHERE actor_kind='admin' AND type IN akcje)` na zapytanie z depozytem; cel ≤ 2 | `inquiry_events` | Pipeline | j.w. | 1 |
| M12 | Zapytania na foundera / tydzień | Liczba zapytań z ≥ 1 zdarzeniem danego admina w tygodniu | `inquiry_events` | Przegląd, Pipeline | j.w. | 1 |
| M13 | Pokrycie | Odsetek zapytań, dla których w chwili wpłynięcia istniał ≥ 1 przewodnik `active` w destynacji i wolny w żądanym terminie; cel 90% | `guide_destinations`, `guide_blocked_dates` | Pipeline, Destynacje | Mapowania przewodnik→destynacja i zakresów dostępności | 4 |

### 7.4 Jakość (Trust & Safety + Guide Partner Management)

| # | Metryka | Definicja i formuła | Źródło | Ekran | Brakuje dziś | Etap |
|---|---|---|---|---|---|---|
| M14 | Review rate („Reviews left”) | klienci po wyjeździe z powiązaną opinią ÷ klienci po wyjeździe, tylko wyjazdy od startu Opieki i bez zaliczek zwróconych w całości; pełna definicja pod tabelą M18–M20b (FA-A.41); cel 75% | `inquiries`, `inquiry_care`, `testimonials`, `reviews`, `deposit_refunds` | Quality | — | A |
| M15 | Odsetek ocen 4+ | `COUNT(rating >= 4) ÷ COUNT(*)`; cel 90% | `reviews` | Quality | — | 4 |
| M16 | Odsetek wyjazdów z incydentem | `wyjazdy z incydentem ÷ zrealizowane`; cel < 5% | `incidents` | Quality | Tabeli `incidents` (dziś nigdzie nie rejestrowane) | 4 |
| M17 | Negatywne opinie per przewodnik | `oceny ≤ 2 tego przewodnika ÷ jego wyjazdy`; cel < 5% | `reviews`, `mv_guide_performance` | Guides | Jawnego `reviews.guide_id` | 4 |

Wszystkie cztery mają w panelu **okno sezonowe z datą odczytu 31 III 2027**, nie kwartał kalendarzowy.

### 7.5 Podaż (New Destinations)

| # | Metryka | Definicja i formuła | Źródło | Ekran | Brakuje dziś | Etap |
|---|---|---|---|---|---|---|
| M18 | Live destynacje | Liczba krajów „Ready” na ekranie Destinations: cztery warunki, pełna definicja pod tabelą (FA-A.41); cel 3 do **30 IX** | `guides`, `guide_price_entries`, `landing_pages` | Destinations | — | A |
| M19 | Przewodnicy per destynacja | Przewodnicy `active` z kraju, także ukryci na stronie; Chile i Argentyna razem; min. 3 | `guides` | Destinations | — | A |
| M20 | Tygodnie od kontaktu do live | `destinations.live_at − first_contact_at`; cel < 6 tygodni | `destinations` | Destynacje | j.w. | 4 |
| M20b | Popyt bez podaży („Asked for, not offered”) | Zapytania od początku per kraj, w którym nie ma aktywnego przewodnika, malejąco; kraj z rozmowy, potem z formularza (`tripFacts()`) | `inquiries`, `inquiry_ai_summaries`, `guides` | Destinations | — | A |

**Destinations i Quality (FA-A.41)** — reguły w `packages/core/src/destinations/readiness.ts` i `packages/core/src/quality/rules.ts`, liczone przy każdym otwarciu, nigdzie nie zapisywane:

| Liczba | Definicja |
|---|---|
| Ready (kraj) | ≥ 3 przewodników `active` (ukryci na stronie też), ≥ 3 z nich z cennikiem, włączona strona kraju i ≥ 1 włączona strona wyjazdu |
| Price lists | aktywni przewodnicy z co najmniej jednym wpisem `confirmed`, który nie jest po `valid_to`; wpis na przyszły sezon się liczy |
| Country page | strona, pod którą prowadzi adres kraju: strona huba albo cel przekierowania (`/iceland` → `/iceland/trips`) |
| Trip page | każda inna włączona strona kraju; strona oferty tylko przy aktywnej ofercie; stary wygląd oferty się nie liczy |
| Compare | te same liczby co w Ads dla tego samego okresu (`computeAds()`), bez „Not assigned” |
| Po wyjeździe | zapytanie Completed albo opłacone z potwierdzonym końcem w przeszłości |
| Ask for a review, Reviews left | po wyjeździe, od startu Opieki (`predates_care = false`), bez zaliczki zwróconej w całości; „left” = klient ma opinię w Reviews albo ze starego formularza |
| Guides: Trips / Problems / Reviews | wyjazdy zakończone (także sprzed Opieki) po `assigned_guide_id`; `trip_incidents` po `guide_id`; opinie po przewodniku zapytania, jedna na klienta |

### 7.6 Binarki i dane zewnętrzne

| # | Metryka | Jak mierzyć | Gdzie | Uwaga |
|---|---|---|---|---|
| M21 | Legal (5 pozycji) | `checklist_items` group `legal`, ręcznie, z datą przeglądu | Pasek na Przeglądzie | Zadania zostają w Notion; panel pokazuje tylko stan |
| M22 | Style book wdrożony | `checklist_items` group `branding` | j.w. | Binarne, bez historii |
| M23 | Brands pitched / signed / delivered | `metric_snapshots`, `source='manual'`, wpis miesięczny | Finanse (sekcja poboczna) | **20 firm to lista w Notion, nie CRM** — nie budujemy modułu; dopiero po bramce 15 X |
| M24 | Instagram followers | `metric_snapshots`, wpis tygodniowy ręczny (API dopiero, gdy się opłaci) | Przegląd (mała liczba) | Nie automatyzować teraz |
| M25 | Czas produkcji jednego posta | **Nie mierzymy w systemie.** Stoper przy pierwszych pięciu postach, potem koniec | — | Metryka procesu, nie produktu |

---

## 8. Plan migracji — dziewięć etapów

Każdy etap kończy się deployem działającej aplikacji. Nie ma momentu „przez trzy tygodnie nic nie działa". Szacunki dla dwóch osób pracujących z Claude Code, przy równoległej obsłudze zapytań.

### Etap 0 — zatamować krwawienie (1–2 dni, obecne repo)

Rzeczy, które szkodzą dziś i nie zależą od przebudowy:

1. Strona `/inquiry-confirmed` albo zmiana `success_url` w `actions/inquiries.ts:290,598` — klient po wpłacie depozytu ląduje na 404.
2. `proxy.ts:64` — redirect zalogowanych z `/account` (nie istnieje) na `/dashboard`.
3. `api/cron/sync-google-ads/route.ts` — `export const GET = POST`; Vercel cron woła GET, więc dzienny sync Ads nie ma prawa się odpalać.
4. `env.ts` — `AI_AUTO_REPLY_ENABLED` na `z.enum(['true','false']).transform(...)`; dziś `z.coerce.boolean()` sprawia, że `"false"` **włącza** agenta.
5. **`/plan-your-trip` zapisuje do `inquiries`** z `source='ads_landing'` zanim wyśle maila. To są płatne leady, dziś niewidoczne w pipeline ani w finansach.
6. **Przechwytywanie UTM** obok istniejącego `gclid` — bez tego M6 nie ma sensu, a każdy dzień bez tego to bezpowrotnie utracona atrybucja.
7. `requireAdmin()` w `inquiries.ts`, `experience-pages.ts`, `ads.ts`, `finances.ts`, `messages.ts`, `reviews.ts`, `ai.ts` — wzorzec z `admin.ts`, tymczasowo w `lib/auth.ts`.
8. Naprawić `20260815_fix_nz_species_casing.sql` (plik ma 1 bajt: znak `4`).
9. `pg_dump` całej bazy. Bez tego nie ruszamy dalej.

### Etap 1 — jedno miejsce na rozmowę + schemat mówi prawdę (gałąź `stage-1`, jeden push)

Cel: **aplikacja jest jedynym miejscem, z którego czyta się i wysyła komunikację z klientem
i przewodnikiem**, a każda wysyłka/odbiór/decyzja zostawia zdarzenie. Bez tego agent nie
ma kontekstu, a metryki czasu nie mają danych. Zero kroków „zaimportuj później".

Dostawa: cała praca na gałęzi `stage-1` i gałęzi podglądowej Supabase. Zadania to osobne
PR-y do `stage-1` z osobnym review. Produkcja dostaje **jedną paczkę** (`db push` +
deploy) po zakończeniu wszystkich zadań i przeszkoleniu zespołu. Hotfixy produkcji w tym
czasie: tylko z `main`, cherry-pick do `stage-1` w tym samym dniu.

1. `supabase db pull` → baseline (FA-1.01, done).
2. `drop_marketplace_leftovers` (FA-1.02).
3. **Maszyna stanów wg §4 + `inquiry_events` + `transition()`** (FA-1.03) — statusy
   „na kogo czekamy", luźne pętle, ścisła ścieżka pieniędzy.
4. **`messages` + wątek na karcie zapytania + e-mail w obie strony** (FA-1.12) — migracja
   `lead_messages`/`inquiry_messages`, wysyłka z wątku, oznaczanie wiadomości jako
   oferta/akceptacja/wpłata, link Stripe generowany z aplikacji.
5. **WhatsApp w obie strony + adapter Instagram bez kluczy** (FA-1.13) — Meta Cloud API,
   szablony na okno 24 h, dopasowanie nieznanych numerów.
6. **Agent w wątku** (FA-1.14) — propozycja odpowiedzi na podstawie całego wątku i bazy
   wiedzy (przewodnicy, oferty, lokacje); admin edytuje i wysyła; auto-wysyłka wyłączona.
7. `inquiries.qualified` (FA-1.04), backfill zdarzeń (FA-1.05), typy (FA-1.06 done),
   martwy kod (FA-1.07/1.08), legacy edytor (FA-1.09), przegląd tygodniowy (FA-1.10),
   CI (FA-1.11).
8. **UI panelu admina** (FA-1.15, dopisane 20 IX 2026) — design system na shadcn/ui w barwach
   FA, lista zapytań, karta zapytania wg etapów flow (stepper ze statusem + pięć zakładek),
   `/admin/weekly`. Tylko powierzchnia; ekrany analityczne z §6 nadal w etapie 6.

Tag `v1-clean` po pushu.

> **Revert `1505c7f3` na `main` — rozbrojone w FA-1.11, commit `6c3b7328`** (`main`
> zmergowany do `stage-1`, revert odwrócony; drzewo `stage-1` bez zmian, `main` jest
> odtąd przodkiem `stage-1`, więc job `sync` z CI jest zielony).

### Etap 2 — szkielet monorepo (3–4 dni)

`pnpm-workspace.yaml` + `turbo.json`; obecna aplikacja w całości do `apps/web` (Vercel root directory `apps/web`, zero zmian funkcjonalnych). `packages/db` przejmuje `supabase/`, typy i klientów. `packages/core` zaczyna od `auth/` (guardy), `events/` (rejestrator) i czterech repozytoriów: `inquiries`, `guides`, `experiences`, `messaging`; `inquiries.ts` (1621 linii) rozbite przy okazji na `inquiries/`, `offers/`, `payments/`, `messaging/`. `packages/ui` — tokeny i preset Tailwind. Reguły ESLint z §3.2 jako błąd; CI: `turbo lint typecheck build` + `supabase db diff`.

### Etap 3 — wydzielenie `apps/admin` (3–5 dni)

Nowa aplikacja na `admin.fjordanglers.com`, auth przez ten sam Supabase, guard w `packages/core`. `git mv` tras `/admin/*` — one już wołają tylko `@fa/core`, więc przenosiny to głównie importy i layout. Crony przechodzą do admina; webhooki zostają w web. Sidenav dostaje `/applications` i `/forms`, których dziś brakuje.

### Etap 4 — refaktor schematu domeny (4–6 dni, najbardziej ryzykowny)

1. Migracja tworząca `offers`, `payments`, `deals`, `customers`, `destinations`, `guide_destinations`, `incidents`, `checklist_items`, `guide_blocked_dates`, `messages` (rename) — **obok** starych kolumn.
2. Backfill w migracji: `inquiries.offer_*` → `offers`; `deposit_*` → `payments`; `internal_*` → `deals`; `inquiry_trip_details` → `brief`; `guide_unavailable_dates` → zakresy; `experiences.max_guests` → `experience_pages`; e-maile → `customers`; `trip_country` + istniejące oferty → `destinations`. Kwoty ×100 → centy, kurs zamrożony z `fx_rates`.
3. `packages/core` przełączony na nowe tabele; maszyna stanów z §3.3 wchodzi tutaj; `emitEvent` z etapu 1 zaczyna wypełniać także zdarzenia płatności i jakości.
4. Tydzień pracy na obu zestawach kolumn (stare read-only), potem `drop_legacy_inquiry_columns`, drop `experiences`/`inquiry_trip_details`/`guide_unavailable_dates`, rename `experience_pages → experiences`.
5. `/offers/[token]` i webhook depozytu przepisane na `offers`/`payments`; idempotency key Stripe bez `Date.now()`.

### Etap 5 — warstwa pomiarowa (3–4 dni)

1. `metric_snapshots`, `fx_rates` + crony: NBP/ECB dziennie, GA4 Data API dziennie (sesje, nowi użytkownicy, czas na stronie), Google Ads (istniejący, naprawiony w etapie 0).
2. Sześć widoków materializowanych z §4.4 + cron `refresh-metrics` o 5:00.
3. `packages/core/metrics` — katalog definicji: klucz, nazwa, jednostka, formuła, cel, źródło, sekcja z tablicy.
4. Testy na formułach: kohorty, mediany, ręczne dotknięcia, przeliczenia walutowe. To jedyne miejsce w systemie, gdzie cicha pomyłka arytmetyczna prowadzi do złej decyzji biznesowej, a nie do widocznego błędu — więc tu testy są obowiązkowe, nie opcjonalne.

### Etap 6 — panel admina (5–7 dni)

Siedem ekranów z §6, w kolejności wartości: **Przegląd tygodniowy → Destynacje → Pipeline → Ads → Finanse → Guides → Quality**. Destynacje tak wysoko, bo dotyczą jedynego celu z twardą datą; Quality na końcu, bo i tak odczyt jest 31 III 2027. Każda liczba klikalna do listy rekordów. Oś czasu zdarzeń na karcie zapytania.

### Etap 7 — front i portal przewodnika (5–8 dni, równolegle z 5–6)

`(marketing)` na `@fa/ui`; `experiences/[slug]` (1617 linii) rozbite na sekcje czytające jeden obiekt z `core.experiences.getPublic(slug)`. Landingi pod reklamy jako `(marketing)/lp/[slug]` — pliki, nie CMS w bazie. `(guide)`: dashboard odchudzony do czterech ekranów (przypisania z accept/decline, kalendarz zakresów, zdjęcia, profil), bez Stripe i IBAN-ów. Blog jako MDX, w nawigacji. Jedno wejście dla leadów: `core.inquiries.create({ source })` używane przez widget, landing, formularz ręczny i matcher wiadomości.

### Etap 8 — utwardzenie (2–3 dni, rozłożone)

Testy tam, gdzie dziś zero pokrycia, a ryzyko największe: maszyna stanów, matcher e-mail/telefon, weryfikacja i idempotencja webhooków, matematyka finansów i metryk, guardy. Playwright na ścieżce zapytanie → oferta → depozyt (Stripe test mode). Przegląd RLS (`get_advisors`). Wygaszenie `whatsapp-bridge`, jeśli Meta Cloud API + Resend Inbound pokrywają cały ruch.

**Suma: ~30–40 dni roboczych.** Etapy 0–1 (4–6 dni) dają większość korzyści operacyjnych i są bezpieczne do zrobienia od razu.

### Zależności

```
Etap 0 ─▶ Etap 1 ─▶ Etap 2 ─▶ Etap 3 ─▶ Etap 4 ─▶ Etap 5 ─▶ Etap 6 ─▶ Etap 8
                                   └──────────────────────▶ Etap 7 ─┘
```

Etap 1 jest bramą do wszystkiego, co czasowe — im później, tym mniej historii na starcie sezonu. Etap 4 jako jedyny niesie ryzyko utraty danych: robimy go na gałęzi Supabase albo na kopii, z backfillem przetestowanym przed dotknięciem produkcji.

---

## 9. Ścieżka minimalna do 30 IX

Wrzesień jest przeładowany — osiem zadań z deadline'em do 15 IX na dwóch founderów, przy jednoczesnym celu 3 destynacji live do 30 IX. Pełna przebudowa nie zmieści się przed sezonem i **nie powinna** próbować. Realny wybór na wrzesień:

**Zrobić (4–6 dni roboczych, rozłożone):** etap 0 w całości, etap 1 punkty 1, 3, 4 (baseline, rejestrator zdarzeń, flaga qualified). To zamyka dziury, które kosztują pieniądze dziś, i uruchamia zbieranie historii przed sezonem.

**Dorzucić jeden ekran, brzydki, w obecnym panelu (1–2 dni):** przegląd tygodniowy na istniejących tabelach. Bez monorepo, bez widoków materializowanych, bez `packages/metrics`. Osiem liczb, które da się policzyć z dzisiejszych danych: prowizja narastająco, bookingi w miesiącu, zapytania i qualified w tygodniu, wydatek na reklamy, koszt per zapytanie, konwersja narastająca, powody przegranych. Ten ekran zostanie wyrzucony w etapie 6 — i to jest w porządku. Cotygodniowy przegląd zaczyna się 1 IX, a nie w listopadzie; ekran, który działa we wrześniu, jest wart więcej niż doskonały ekran w listopadzie.

**Odłożyć na po 30 IX:** monorepo, `apps/admin`, refaktor schematu, warstwa pomiarowa, pozostałe sześć ekranów, front.

Jedyny wyjątek, który warto rozważyć przed 30 IX, to **`/destinations` w prostej formie** — nawet jako ręczna checklista trzech warunków na trzy destynacje. Nie dlatego, że to metryka, tylko dlatego, że to jedyna lista, która pilnuje celu z twardą datą.

---

**Dopisek 16 IX.** Etap 1 w nowym kształcie nie zmieści się przed 30 IX i nie próbuje. Do 30 IX na
produkcji zostaje etap 0. `stage-1` idzie na produkcję jako paczka, gdy FA-1.03, 1.12,
1.13 są `done` i zespół przeszedł wdrożenie; FA-1.14 może dojechać w drugiej paczce.

**Dopisek 19 IX.** Etap 1 wszedł na produkcję 19 IX 2026 (merge #60, SHA `9868956d`). Wdrożone zadania: FA-1.01, 1.02, 1.03, 1.06, 1.11, 1.12, 1.13. FA-1.13 jest wdrożone kodowo, ale nieaktywne do czasu odblokowania konta Meta (odwołanie złożone 18 IX 2026 w Account Quality). Wieczorem tego samego dnia paczka 2 (FA-1.04 + FA-1.05, PR #63, `db push` bez incydentu) — `inquiry_events` ma 785 wierszy (99 created + 684 messages + 1 offer + 1 webhook live), `qualified = unknown` dla 99 zapytań. Do następnego push zostają FA-1.07, 1.08, 1.09, 1.10, 1.14.

**Dopisek 20 IX.** Ekran „przegląd tygodniowy” z tego punktu: zrobione w FA-1.10, `/admin/weekly`, do usunięcia w etapie 6.

**Dopisek 21 IX.** Paczka 2 etapu 1 (FA-1.07, 1.08, 1.09, 1.10, 1.16 + fix FA-1.13 guide_contacts) na produkcji 21 IX przez merge PR #74 do main (SHA `f08de24d`). Migracja `20261004000000_guide_contacts` zastosowana przez tj `db push` po checkliście (backup `backups/20260921-1323`, Local=Remote, `guide_contacts` z RLS, `guides.phone_e164` usunięta). Smoke test prod ok. FA-1.14 zostaje.

---

## 10. Zasady na przyszłość

Syf powstał z szybkiego eksperymentowania, a eksperymentować będziecie dalej. Różnica ma być w sprzątaniu:

1. **Schemat tylko przez migracje.** `supabase migration new` → PR → CI sprawdza `db diff`. Zmiana w dashboardzie to incydent, nie skrót.
2. **Eksperyment ma termin.** Każda nowa tabela/kolumna „na próbę" dostaje w opisie PR datę decyzji (max 30 dni). Po terminie albo wchodzi do `packages/core` z testem, albo wylatuje razem z migracją drop.
3. **Jedno miejsce na tabelę.** Każda tabela ma dokładnie jeden plik repozytorium; nowy `.from()` poza nim nie przechodzi lintu.
4. **Jedno miejsce na metrykę.** Formuła żyje w `packages/core/metrics` i nigdzie indziej. Liczba w panelu, w raporcie i w Notion ma wychodzić z tego samego kodu.
5. **Zdarzenie razem z mutacją.** Zmiana stanu bez zdarzenia to błąd tej samej klasy co zapis bez autoryzacji.
6. **Typy w CI, nie z ręki.** `gen types` w pipeline; `as any` w `packages/core` to błąd lintu.
7. **`CLAUDE.md` opisuje to, co jest.** Dzisiejszy opisuje marketplace ze Stripe Connect, którego nie ma, więc każda sesja z agentem zaczyna od złych założeń. Nowy: krótki root + per pakiet (`packages/core/CLAUDE.md` — maszyna stanów, guardy, zdarzenia; `packages/db/CLAUDE.md` — konwencje migracji).
8. **Martwy kod znika w tym samym PR, który go zastępuje.** `knip` w CI.

---

## 11. Czego świadomie nie robimy

Stripe Connect, tiery płatności, silnik anulacji i payouty z `CLAUDE.md` — nie budujemy; `payments` jest na to gotowe, gdyby wróciło. Nie migrujemy bazy ani frameworka. Nie przepisujemy `experiences/[slug]` wizualnie — działa i konwertuje, zmienia się tylko źródło danych. Nie budujemy CMS-a dla bloga i landingów. Nie budujemy CRM-u dla dwudziestu marek ani modułu do liczenia followersów. Nie mierzymy w systemie czasu produkcji posta. Nie robimy big-bangowego cutovera: ani jednego dnia z dwiema wersjami bazy na produkcji.

---

## Załącznik A — skrypt do policzenia bazy przed etapem 1

```sql
-- A1. tabele: wiersze, rozmiar, aktywność
select c.relname as table_name, c.reltuples::bigint as est_rows,
       pg_size_pretty(pg_total_relation_size(c.oid)) as size,
       s.n_tup_ins, s.n_tup_upd, s.n_tup_del, s.last_autoanalyze
from pg_class c join pg_namespace n on n.oid = c.relnamespace
left join pg_stat_user_tables s on s.relid = c.oid
where n.nspname='public' and c.relkind='r' order by est_rows desc;

-- A2. kolumny w 100% NULL na kluczowych tabelach
do $$
declare r record; cnt bigint; nulls bigint;
begin
  for r in select table_name, column_name from information_schema.columns
           where table_schema='public' and table_name in
             ('inquiries','guides','experience_pages','experience_page_options','bookings','experiences')
  loop
    execute format('select count(*), count(*) filter (where %I is null) from public.%I',
                   r.column_name, r.table_name) into cnt, nulls;
    if cnt > 0 and nulls = cnt then raise notice 'ALL NULL: %.%', r.table_name, r.column_name; end if;
  end loop;
end $$;

-- A3. dryf: kolumny w bazie vs migracje w repo (porównaj ręcznie)
select table_name, column_name, data_type from information_schema.columns
where table_schema='public' and table_name in ('inquiries','guides','experience_pages')
order by table_name, ordinal_position;

-- A4. bookings: czy jest cokolwiek poza pending
select status, count(*) from bookings group by 1;

-- A5. baseline metryk: ile historii da się odtworzyć bez zdarzeń
select date_trunc('month', created_at) as m,
       count(*) as zapytania,
       count(*) filter (where offer_sent_at is not null) as z_ofertą,
       count(*) filter (where deposit_paid_at is not null) as z_depozytem,
       round(avg(extract(epoch from (offer_sent_at - created_at))/86400)::numeric, 1) as dni_do_oferty_avg
from inquiries group by 1 order by 1;
```

## Załącznik B — mapowanie starych kolumn na nowe (backfill, etap 4)

| Stare | Nowe |
|---|---|
| `inquiries.offer_total_eur`, `offer_deposit_eur` | `offers.total_cents`, `deposit_cents` (×100), `currency='EUR'` |
| `inquiries.offer_token`, `offer_token_expires_at`, `offer_sent_at` | `offers.token`, `token_expires_at`, `sent_at` |
| `inquiries.offer_{trip_plan,notes,inclusions,what_to_bring,questions,answers,license_*,refund_reason,location*,photos,schedule,options}`, `selected_option_id` | `offers.*` 1:1 |
| `inquiries.deposit_amount`, `deposit_stripe_session_id`, `deposit_paid_at` | `payments(kind='deposit', provider='stripe', amount_cents, provider_session_id, paid_at, status='paid')` |
| `inquiries.internal_deal_total_eur`, `internal_commission_eur`, `deal_currency` | `deals.total_cents`, `commission_cents`, `currency`, `fx_rate_pln` |
| `inquiry_trip_details.*` | `inquiries.brief JSONB` |
| `guide_unavailable_dates(guide_id, date)` | `guide_blocked_dates(guide_id, date_from, date_to)` — scalanie ciągłych dni |
| `experiences.max_guests` | `experience_pages.max_guests` po `trip_id` |
| `inquiries.angler_email` (znormalizowany) | `customers.email_normalized` + `inquiries.customer_id` |
| `inquiries.trip_country` + opublikowane oferty | `destinations` + `experiences.destination_id` |
| `lead_messages` | `messages` (rename) + `external_id UNIQUE` |
| `leads` | `guide_applications` (rename); `guides.lead_id` → `application_id` |
| `guides.boat_{name,type,length_m,engine,capacity}` | `guides.boat JSONB` |
| `guides.average_rating`, `total_reviews` | liczone z `reviews` |

## Załącznik C — katalog typów zdarzeń (etap 1)

Minimalny zestaw pokrywający **to, co dziś naprawdę się dzieje**. Każde zdarzenie ma
`channel` (gdzie) i `source` (jak trafiło do bazy). Zdarzenie powstaje jako skutek akcji
w aplikacji — nigdy jako osobny krok „dopisz".

| Typ | Aktor | Kanał | Emitowany w | Zasila |
|---|---|---|---|---|
| `inquiry.created` | system / admin | app | `core.inquiries.create` | M5, M7, M9b |
| `inquiry.qualified_set` | agent / admin | app | klasyfikacja + korekta (FA-1.04) | M5, M6 |
| `message.sent` | admin (tekst: admin lub agent) | email / whatsapp / instagram | wysyłka z wątku; `payload.counterpart`, `payload.drafted_by`; `payload.by_hand` = SMS wysłany ręcznie z telefonu, zapisany przez panel (FA-A.46); `payload.follow_up` = który to follow-up (1, 2, 3 lub `last`; 0 = z dni wypadałby, ale to odpowiedź), `payload.offer` = z ofertą w załączniku (FA-A.47) | M11, M12, czas odpowiedzi, porównanie follow-upów |
| `message.follow_up_set` | admin / system | app / webhook | `noteFollowUp()` (FA-A.47): wiadomość do klienta zapisana przez funkcję DB albo kopię z naszej skrzynki jest follow-upem; `message_id`, `payload.follow_up` jak wyżej | porównanie follow-upów |
| `message.received` | angler / guide | email / whatsapp / instagram | webhooki + dopasowanie z `unmatched_messages` | czas odpowiedzi, M10 |
| `conversation.added` | admin | app | osoba dodaje wiadomości ze screenów, do karty albo z nowym zapytaniem (FA-A.37, funkcje DB `add_conversation_messages`, `create_inquiry_from_panel`); `payload.channel`, `payload.messages` (liczba). Każda wiadomość ma też własne `message.received` / `message.sent` z `source='import'`, prawdziwym `occurred_at` i `payload.added_by` | — |
| `inquiry.contact_added` | admin | app | osoba dopisuje e-mail do zapytania bez e-maila (FA-A.37, funkcja DB `set_inquiry_email`); `payload.field` = email, nigdy adres | — |
| `guide.contacted` | admin | j.w. | pierwsza wiadomość wychodząca do danego przewodnika w tym zapytaniu (pochodna `message.sent`) | M10 (start zegara przewodnika) |
| `guide.offer_received` | guide | j.w. | admin oznacza wiadomość przychodzącą od przewodnika jako „to jest oferta" (jedno kliknięcie w wątku, zapisuje cenę/termin) | M10 odcinek 2 |
| `offer.presented` | admin | j.w. | wiadomość wychodząca do klienta oznaczona „przedstawia ofertę" — albo bez wiadomości (FA-1.76: „Mark as presented” z oferty przedstawionej poza wątkiem, oraz po drodze, gdy admin od razu klika „Client accepted” przy ofercie `draft`); także `source='backfill'` z FA-1.38 (`recordPastOffer()`, `channel='app'`, `occurred_at` = data wysłania oferty — jedyny writer `inquiries.offer_sent_at` w kodzie) | M7, M10 |
| `offer.accepted` / `offer.declined` | angler | j.w. | admin oznacza odpowiedź klienta; `declined` → `inquiry.lost` | M7 |
| `offer.updated` | admin | app | admin edytuje pozycje oferty w miejscu na karcie „Next step” (FA-1.74, `updateOfferOptions`; etap bez zmian); `payload.offer_id`, `payload.before`, `payload.after` (pozycje: `id`, `label`, `price_cents`, `currency`) | M11, ostrzeżenie o depozycie od starej ceny |
| `offer.reverted` | admin | app | admin cofa krok oferty na karcie „Next step” (FA-1.76): `accepted → presented` („Change accepted option”; przy aktywnym linku depozytu link wyłączony w Stripe, zapytanie `awaiting_payment → offer_presented`; kwota depozytu ustawiona dla wycofanej pozycji wyczyszczona — tj 2026-10-27, opcja B), `presented → draft` („Back to draft”), `declined → draft` („Reopen offer”); `payload.offer_id`, `payload.from`, `payload.to`, opcjonalnie `payload.option_id`, `payload.link_id`, `payload.deposit_cleared` (`amount_cents`, `currency`, `eur_rate`, `eur_rate_at` — wyczyszczony depozyt) | historia oferty |
| `offer.superseded` | admin | app | odrzucona oferta zastąpiona nową z formularza („New offer”, FA-1.76, `markAsGuideOffer` z `supersedesOfferId`); `payload.offer_id` (stara), `payload.superseded_by` (nowa) | historia oferty |
| `payment.link_sent` | admin | stripe | link generowany **z aplikacji** (Stripe Payment Link API z `metadata.inquiry_id`) i wklejany do wiadomości w wątku; `payload.amount_cents`, `payload.currency`, `payload.link_id`, od FA-1.77 także `payload.product_id`, `payload.name`, `payload.description` (nazwa i opis produktu Stripe z karty) | M11 |
| `payment.link_details_updated` | admin | app | admin zmienia nazwę / opis produktu Stripe aktywnego linku na karcie „Next step” (FA-1.77, `updatePaymentLinkDetails`; `products.update`, adres linku bez zmian, żadna kolumna zapytania się nie zmienia); `payload.link_id`, `payload.product_id`, `payload.before`, `payload.after` (`name`, `description`; `before` null, gdy linku sprzed FA-1.77 nie da się odczytać) | historia linku |
| `payment.received` | system | stripe | webhook `checkout.session.completed` / `payment_link` z `metadata.inquiry_id`; awaryjnie `UnmatchedLinker` (source=app); także `source='backfill'` z FA-1.37 (`recordPastPayment()`, `channel='app'`, `occurred_at` = data wpłaty) | M1, M2, M3, M7 |
| `payment.refunded` | system / admin | stripe / app | zwrot zaliczki (FA-A.40), w jednej transakcji z zapisem: zrobiony w Stripe (`record_stripe_refund`, source `webhook` albo `backfill`, `occurred_at` = chwila zwrotu) albo zaznaczony przez właściciela (`mark_refund`); `payload.refund_id`, `payload.amount_cents`, `payload.currency`, `payload.refunded_on`, przy zwrocie w Stripe `payload.stripe_refund_id`; faza bez zmian | zarobek, rezerwacje |
| `payment.refund_taken_back` | admin | app | właściciel cofa zwrot zaznaczony przez pomyłkę (FA-A.40, `take_back_refund`, ta sama transakcja); `payload.refund_id`, `payload.amount_cents`, `payload.currency`, `payload.refunded_on` | zarobek, rezerwacje |
| `payment.refund_failed` | system | stripe | Stripe zgłasza, że zwrot się nie udał, więc się nie liczy (FA-A.40, `record_stripe_refund`, ta sama transakcja); payload jak `payment.refunded` | zarobek, rezerwacje |
| `payment.refund_refused` | system | stripe | baza odmówiła zapisania zwrotu ze Stripe, bo nie mieści się w zaliczce (za duży, inna waluta, sprzed wpłaty) — raz na zwrot, `recordStripeRefund()` (FA-A.40); `payload.stripe_refund_id`, `payload.stripe_session_id`, `payload.amount_cents`, `payload.currency`, `payload.refunded_at`, `payload.reason`. Otwarte, dopóki `deposit_refunds` nie ma tego `stripe_refund_id`; próba ponowna po „Take back” i co dzień | ostrzeżenie na karcie i w Finances |
| `guide.notified_paid` | admin | j.w. | wiadomość do przewodnika oznaczona „poinformowano o wpłacie"; od FA-1.76 wiadomość opcjonalna (powiadomienie poza wątkiem) | M11 |
| `contacts.exchanged` | admin | j.w. | wiadomości z numerami do obu stron (jedna akcja w wątku); od FA-1.76 wiadomość opcjonalna; od FA-A.20 stawia ptaszek `handed_over_at` / `handed_over_by`, faza zostaje `paid` | hand-over |
| `status.changed` | admin / system / agent / angler | app / webhook | `transition()`; payload: `reason`, `facts` (lokalizacja, osoby, długość, wartość z kursem — tylko znane, FA-A.21), `evidence_message_id` przy zmianie przez AI; także `source='backfill'` z FA-1.38 (`recordPastLoss()`, jedno z dwóch zdarzeń przy przeskoku do `lost` z przeszłą datą); przejście do Went silent (`lost` + `client_silent`, ręcznie albo z crona `went-silent`) niesie `payload.last_follow_up_on` = dzień ostatniego follow-upu (FA-A.47) | lejek, `stage_reached` |
| `inquiry.client_wrote_while_postponed` | system | j.w. co wiadomość | `applyAnglerMessage()` (FA-A.20): pierwsza wiadomość klienta, gdy zapytanie jest `postponed`; faza i data bez zmian | oznaczenie „klient napisał” |
| `inquiry.return_date_changed` | admin | app | `changeReturnDate()` (FA-A.23): osoba zmienia datę powrotu odłożonego zapytania w miejscu; faza i znacznik „client wrote” bez zmian | `from`, `to` (`YYYY-MM-DD`) |
| `inquiry.follow_up_skipped` | admin | app | „No follow-up” na karcie Went silent (FA-A.47, `skipLastFollowUp()`): ostatni follow-up nie wyjdzie, zapytanie znika z „Dziś” | — |
| `inquiry.lost` | admin / system (cron `went-silent`, FA-A.47) | app / cron | `transition(lost)` z `lost_reason_code`; także `source='backfill'` z FA-1.38 (`recordPastLoss()`, `channel='app'`, `occurred_at` = data przegranej) | powody przegranych |
| `trip.completed` | admin / system | app | data zakończenia | M14–M16 |
| `trip.dates_confirmed` | admin | app | trip_start, trip_end (FA-A.29, „Opieka”) | M14–M16 |
| `trip.care_contact_done` | admin | app | contact: cared / before_30 / before_7 / after_trip (FA-A.29, „Opieka”) | — |
| `trip.dates_changed` | admin | app | osoba zmienia potwierdzone daty wyjazdu (FA-A.38, funkcja DB `care_change_dates`); `payload.from_start`, `payload.from_end`, `payload.trip_start`, `payload.trip_end`; wyjazd zakończony z datami jeszcze przed nim dostaje też `status.changed` completed → paid | M14–M16 |
| `trip.no_dates_allowed` | admin | app | FA pozwala pokazać opłaconego klienta przewodnikowi bez dat (FA-A.34, funkcja DB `allow_no_dates`); `payload.reason` = voucher | — |
| `guide.assigned` | admin | app | osoba przypisuje albo zmienia przewodnika opłaconego wyjazdu na karcie; niczego nie wysyła (FA-A.34, funkcja DB `assign_guide`); `payload.guide_id`, `payload.previous_guide_id` | — |
| `offer.custom_set` | admin | app | osoba zaznacza albo odznacza, że klient ma własną ofertę (FA-A.35, funkcja DB `client_offer_mark`); `payload.value` = true / false | — |
| `offer.file_added` | admin | app | wgrany plik oferty klienta, gdy bieżącego nie było (FA-A.35, funkcja DB `client_offer_file_add`); `payload.file_id` | — |
| `offer.file_replaced` | admin | app | nowa wersja pliku oferty w miejsce bieżącej, poprzednia zostaje w historii (FA-A.35, funkcja DB `client_offer_file_add`); `payload.file_id`, `payload.previous_file_id` | — |
| `offer.file_removed` | admin | app | bieżący plik oferty wycofany, zostaje w historii (FA-A.35, funkcja DB `client_offer_file_withdraw`); `payload.file_id`; od FA-A.36 kończy też wersję przewodnika, wtedy `payload.publication_id`; od FA-A.42 cofa gotowe zlecenie do przygotowania, wtedy `payload.request_id` | — |
| `offer.read_started` | admin | app | AI zaczyna czytać bieżący plik oferty, po wgraniu albo po „Try again” (FA-A.36, funkcja DB `client_offer_read_start`); `payload.file_id` | — |
| `offer.file_read` | agent | app | odczyt się skończył (FA-A.36, funkcja DB `client_offer_read_finish`); `payload.file_id`, `payload.state` = done / failed / no_text, `payload.fields_read` (liczba) | — |
| `offer.field_picked` | admin | app | osoba wybiera jeden z wariantów z pliku (FA-A.36, funkcja DB `client_offer_field_pick`); `payload.file_id`, `payload.field` | — |
| `offer.field_typed` | admin | app | osoba poprawia albo wpisuje pole (FA-A.36, funkcja DB `client_offer_field_type`); `payload.file_id`, `payload.field` (nazwa, nigdy treść) | — |
| `offer.field_ticked` | admin | app | osoba odhacza pole jako sprawdzone albo to cofa (FA-A.36, funkcja DB `client_offer_field_tick`); `payload.file_id`, `payload.field`, `payload.value` = true / false | — |
| `offer.published` | admin | app | „Confirm”: pola z haczykiem stają się wersją dla przewodnika (FA-A.36, funkcja DB `client_offer_publish`); `payload.file_id`, `payload.publication_id`, `payload.fields` (nazwy) | — |
| `offer.requested` | admin | app | „Accept and ask”: osoba zleca ofertę klienta komuś z zespołu (FA-A.42, funkcja DB `offer_request_add`); `payload.request_id`, `payload.assignee_id`, `payload.deadline`, `payload.marked` = true, gdy zlecenie włączyło też znacznik oferty | — |
| `offer.request_deadline_changed` | admin | app | zmieniony termin zlecenia (FA-A.42, funkcja DB `offer_request_deadline`); `payload.request_id`, `payload.from`, `payload.to` | — |
| `offer.request_withdrawn` | admin | app | zlecenie wycofane, pliki zostają (FA-A.42, funkcja DB `offer_request_withdraw`); `payload.request_id` | — |
| `offer.request_ready` | admin | app | „Offer ready”: oferta czeka na wysłanie (FA-A.42, funkcja DB `offer_request_ready`); `payload.request_id`, `payload.file_id` | — |
| `offer.request_sent` | admin | app | zlecona oferta poszła do klienta (FA-A.42, funkcje DB `offer_request_sent_with`, `offer_request_mark_sent`); `payload.request_id`, `payload.by_hand`; gdy niosła ją odpowiedź, także `payload.message_id`, `payload.file_id` | — |
| `offer.request_emailed` | system | email | mail do osoby, która robi ofertę, wyszedł albo nie (FA-A.42, funkcja DB `offer_request_email_done`); `payload.request_id`, `payload.sent` = true / false, bez adresu | — |
| `offer.request_email_retried` | admin | app | „Send again” po nieudanym mailu (FA-A.42, funkcja DB `offer_request_email_again`); `payload.request_id` | — |
| `guide.amount_set` | admin | app | osoba potwierdza kwotę, którą dostanie przewodnik (FA-A.34, funkcja DB `set_guide_amount`); `payload.guide_id`, `payload.amount_cents`, `payload.currency`, `payload.lines` (nazwa, centy) | — |
| `agent.auto_send_decided` | agent | email | `autoSendReply()` po każdej próbie auto-wysyłki (FA-1.27); `payload.sent`, `payload.score`, `payload.reasons`, `payload.draft_message_id` | M11 (nie liczy się jako ręczne dotknięcie) |
| `deposit.amount_set` | admin | app | admin ustawia kwotę depozytu na karcie zapytania (FA-1.28); `payload.amount_cents`, `payload.currency`, `payload.eur_rate`, `payload.eur_rate_at` | M1, M3 |
| `inquiry.history_corrected` | admin | app | admin koryguje `inquiries.created_at` na wcześniejszą datę (FA-1.38, `correctReceivedDate()`, zawsze `source='backfill'`); `payload.field='created_at'`, `payload.from`, `payload.to` | M5, M7, M9b (baza kohorty po `created_at`) |
| `review.requested` | admin | app | powstał link do własnego formularza opinii (FA-1.59); od FA-A.38 nie jest emitowane, zostaje dla historii; nowa recenzja dostaje `experience_id` z zapytania; `payload.experience_id` (może być null) | S10, M14–M15 |
| `review.link_sent` | admin | kanał wiadomości | gotowa wiadomość po wyjeździe wyszła z linkiem do profilu na Trustpilot (FA-A.38, funkcja DB `after_trip_message_sent`); `message_id` = ta wiadomość | — |
| `review.submitted` | angler | app | klient wysyła recenzję (`submitReview`, FA-1.59); `payload.publish_consent` (bool) | S10, M15 |
| `incident.opened` | admin | app | osoba zapisuje problem na wyjeździe (FA-A.38, funkcja DB `incident_open`, tabela `trip_incidents`); `payload.incident_id`, `payload.guide_id`, nigdy treść | M16 |
| `incident.resolved` | admin | app | zapisane, jak problem się skończył (FA-A.38, funkcja DB `incident_resolve`); `payload` jak wyżej | M16 |
| `inquiry.brief_updated` | admin | app | admin zapisuje Trip Brief na karcie zapytania (FA-M.07, `saveTripDetails()`; `inquiry_trip_details`); tylko gdy coś się zmieniło; `payload.fields` — nazwy zmienionych pól (także wyczyszczonych), nigdy ich treść | oś czasu zapytania (do M11 nie liczone — pytanie do tj w FA-M.07) |
| `guide.request_sent` | admin | kanał zlecenia (whatsapp / email) | FA tworzy zlecenie do przewodnika (FA-M.03, funkcja DB `create_guide_request` — w tej samej transakcji co rekord `guide_requests` i skrót na `inquiries`); `payload.request_id`, `payload.guide_id`, `payload.channel`, `payload.expires_at`, `payload.trip_country_set` (FA-M.05 D4: kraj przewodnika wpisany do zapytania bez kraju; inaczej null); nigdy token ani link | czas zlecenie → odpowiedź (MVP), M10 |
| `guide.request_opened` | guide | app | pierwsze otwarcie linku zlecenia — tylko pierwsze (`open_guide_request`); `payload.request_id`, `payload.guide_id` | przypomnienie (FA-M.06), oś czasu zlecenia |
| `guide.request_answered` | guide | app | odpowiedź przewodnika — link (`answer_guide_request`) albo dashboard (`answer_guide_request_for_guide`, tj D2 b); raz na zlecenie (ta sama odpowiedź ponownie = bez zdarzenia); `payload.request_id`, `payload.guide_id`, `payload.answer` (`accepted` / `declined` / `other_dates`), `payload.alt_dates`, `payload.has_note` (treść notatki nie trafia do zdarzenia). **Wariant bez `request_id`** (dozwolony): odpowiedź z dashboardu na przypisanie sprzed FA-M.03 (brak rekordu zlecenia) — `payload.guide_id`, `payload.answer`, `payload.alt_dates = []`, `payload.has_note`. **Wariant „w imieniu” (FA-M.05 D1 b, `accept_guide_request_on_behalf`): aktor = admin** (`actor_kind='admin'`), `payload.answer='accepted'`, `payload.on_behalf_of_guide=true`; `inquiries.guide_responded_at` zostaje NULL. **Reguła metryki (tj 2026-11-23): czas odpowiedzi przewodnika liczy wyłącznie odpowiedzi z `actor_kind='guide'`; odpowiedzi „w imieniu” są wyłączone.** | czas zlecenie → odpowiedź (MVP), M10 |
| `guide.request_withdrawn` | admin | app | FA wycofuje zlecenie — link przestaje działać (`withdraw_guide_request`, wywołuje FA-M.05); `payload.request_id`, `payload.guide_id`, `payload.was_answered`, `payload.detached` (FA-M.05 D2: wycofanie najnowszego zlecenia odpina przewodnika od zapytania) | oś czasu zlecenia |
| `guide.unassigned` | admin | app | FA odpina przewodnika przypiętego bez otwartego zlecenia — przypisania sprzed FA-M.03 (`unassign_guide_without_request`, FA-M.05 D3); `payload.guide_id` | oś czasu zlecenia |
| `guide.request_push_sent` | system | app | push do przewodnika po wysłaniu zlecenia (FA-M.12, `notifyGuideOfNewRequest`, po odpowiedzi); tylko gdy push był próbowany — klucze VAPID są i login przewodnika ma ≥ 1 subskrypcję (tj D3 A); `payload.request_id`, `payload.guide_id`, `payload.sent`, `payload.failed` (w tym gone), `payload.removed` (usunięte 404/410). Bez tokenu, linku i endpointu | oś czasu zlecenia; odsetek zleceń, które dotarły pushem |
| `guide.offer_push_sent` | admin | app | „Notify guide”: osoba powiadamia przewodnika, że oferta jest gotowa (FA-M.24, `notifyGuide`); tylko gdy push dotarł do co najmniej jednego urządzenia; `payload.guide_id`, `payload.assignment_no` (które to przypisanie przewodnika), `payload.sent`, `payload.failed` (w tym gone), `payload.removed`. Bez tekstu, nazwiska, adresu i endpointu | „Last notified” na karcie |
| `guide.dates_push_sent` | admin | app | „Notify” po „Change dates”: osoba powiadamia przewodnika o nowych datach (FA-A.38, `notifyGuide`); warunki i payload jak w `guide.offer_push_sent` | oś czasu klienta |

Zarezerwowane, bez emisji w etapie 1 (w `types.ts` z komentarzem `// stage N`):
`agent.round_completed`, `inquiry.brief_completed`,
`guide.accepted`/`declined` (FA-M.03 D1 a: nie emitowane — odpowiedź niesie `guide.request_answered`), `offer.viewed`.

Usunięte z katalogu (brak odpowiednika w rzeczywistym procesie): `offer.created`,
`offer.sent` (builder ofert i `sendOfferEmail` nie są używane),
`deposit.link_sent`/`deposit.paid` (zastąpione `payment.*`).

Historia przed 2026-09-16 (backfill FA-1.05, źródła potwierdzone audytem prod): `inquiry.created` z `inquiries.created_at` (99 wierszy), `message.sent`/`message.received` z `messages` (684 wiersze). `offer.presented` — 1 wiersz z `inquiries.offer_sent_at`. `payment.received`, `guide.contacted` i `inquiry.lost` nie mają historii sprzed stage-1 — brak wiarygodnego timestampu lub brak wierszy źródłowych.

**Ręczne dotknięcie** = zdarzenie `actor_kind='admin'` typu `message.sent`,
`status.changed`, `payment.link_sent`, `contacts.exchanged`, `offer.updated` (FA-1.74, tj D-B 2026-10-27). M11 = liczba takich zdarzeń
na zapytanie zakończone wpłatą.
