# Tory równoległe — „wszystko na CMS” (FA-1.67, FA-7.11–7.17)

Plan dla tj i agentów: co idzie równolegle, kto jest właścicielem których plików, w jakiej
kolejności wchodzi na produkcję. Wzór: tory DCS (`agent-workflow/projects/dcs/project.md`).
Zadania są w swoich plikach; ten plik nie powtarza ich zakresu.

## Fale

```
Fala 0 — 3 naraz        Fala 1 — 3 naraz                 Fala 2
A  FA-7.11 fundament ─┬→ A  FA-7.12 wspólne sekcje
B  FA-1.67 tory ──────┼→ B  FA-7.13 CMS experience ──┬─→ D  FA-7.16 wgranie 19 stron → przegląd → przepinanie
                      └→ C  FA-7.14 huby             │                                             ↓
D  FA-7.15 mapowanie treści (bez bazy) ──────────────┘                                   B  FA-7.17 sprzątanie
```

- Fala 1 rusza po merge **obu**: FA-7.11 (wraz z migracją na prod) i FA-1.67.
- FA-7.15 nie ma zależności. Jeśli nie skończy się w fali 0, idzie dalej obok fali 1 jako czwarty tor.
- FA-7.16 potrzebuje FA-7.12, FA-7.13 i FA-7.15; punkt z Coyhaique także FA-7.14.
- Ścieżka krytyczna: FA-7.11 → FA-7.13 → FA-7.16 → przegląd Krzycha → FA-7.17.

## Tory i środowiska

| Tor | Zadania | Worktree | Baza (`project_id`) | Porty Supabase | `next dev` |
|---|---|---|---|---|---|
| A | 7.11, 7.12 | `~/fa-lane-a` | `fa_a` | 584xx | 3410 |
| B | 1.67, 7.13, 7.17 | `~/fa-lane-b` | `fa_b` | 594xx | 3420 |
| C | 7.14 | `~/fa-lane-c` | `fa_c` | 604xx | 3430 |
| D | 7.15 (bez bazy), 7.16 | `~/fa-lane-d` | `fa_d` | 614xx | 3440 |

Każdy tor ma własny katalog, bazę postawioną od zera z migracji i seeda, porty, plik env i katalog
zrzutów. Nie ma w nim `.env.local`, bo ten wskazuje produkcję. Sesję Claude Code uruchamia się
**w katalogu toru**. Żaden tor nie zatrzymuje, nie resetuje ani nie czyta bazy innego.

Wyjątek fali 0: skrypt toru powstaje dopiero w FA-1.67, więc FA-7.11 pracuje w `~/fa-lane-a` na
domyślnym stacku `fjordanglers` (544xx). Warunek: nikt inny go wtedy nie używa (`docker ps` + pytanie do
tj przed `db reset`). Od FA-7.12 tor A ma własną bazę.

## Kto zmienia które pliki

Równolegle idą tylko zadania, które się tu nie pokrywają. Potrzebna zmiana w cudzym pliku = STOP
i pytanie do tj, nie poprawka „przy okazji”.

| Obszar | Właściciel |
|---|---|
| schemat bazy, `database.types.ts`, `supabase/config.toml` (sekcje poza portami) | tylko FA-7.11 |
| `src/lib/landing/{page,editor,section-types}.ts`, `landing-queries.ts`, `section-registry.tsx`, `sitemap.ts` | FA-7.11; potem tylko jedna linia rejestracji własnego typu |
| `src/app/admin/pages/**`, `src/actions/landing.ts`, `src/actions/hub-season-calendar.ts`, `src/components/admin/landing/**` (od FA-A.30 wspólne dla obu paneli: `packages/ui/src/cms/`, `packages/db/src/cms/`), `src/components/admin/hub-season-calendar-form*` | tor A (FA-7.12) |
| `src/app/experiences/**`, `src/app/admin/experiences/**`, `src/components/admin/experience-v2-editor/**`, `src/app/api/inquiries/**`, `src/lib/inquiries/create.ts`, `src/lib/pricing/**`, `src/lib/landing/types/experience.ts` | tor B (FA-7.13) |
| `src/app/(hub)/[destination]/page.tsx`, `src/components/destination-hub/**`, `src/app/admin/hubs/**`, `src/lib/hubs/**`, `src/actions/hubs.ts`, `src/components/home/**`, `src/lib/landing/types/hub.ts` | tor C (FA-7.14) |
| `apps/web/scripts/cms-content/**`, `apps/web/data/cms/**`, `docs/ops/cms-przeglad-experience.md` | tor D (FA-7.15, 7.16) |
| `scripts/lane.sh`, `src/tests/setup.ts`, `next.config.ts`, `playwright.config.ts`, `docs/05-agent-operations.md` §9 | FA-1.67 |

`src/lib/supabase/queries.ts` jest wspólny: tor B zmienia tylko `getExperienceRouting`, tor C tylko
funkcje hubów. Nowe odczyty idą do własnych modułów (`landing-experience.ts`, `landing-hub.ts`).

Pliki, które dotykają wszyscy:
- **Migracje.** W fali 1 tylko z danymi. Wersja pliku: data dnia + zakres toru — A `01xxxx`, B `02xxxx`,
  C `03xxxx`, D `04xxxx` — żeby dwie gałęzie nie wzięły tego samego numeru.
- **Seed.** Nie edytować `supabase/seed.sql`; każdy tor ma własny plik `supabase/seeds/<tor>-*.sql`.
- **`INDEX.md`.** Tylko własny wiersz. **`deferred-tasks.md`:** dopisywać na końcu; przy konflikcie zostają obie strony.

## Kontrakt między torami

Ustala go FA-7.11. Do jego merge obowiązuje to, co tutaj — na tym opiera się FA-7.15.

- `landing_pages.kind`: `page` (dziś: Islandia), `hub` (adres `/<hub>`), `experience` (adres `/experiences/<slug oferty>`).
- Strona experience'u wskazuje ofertę (`experience_id`, najwyżej jedna na ofertę). `visible = true` znaczy „publicznie rysujemy nową”, `false` — starą. To jest cały przełącznik stara/nowa.
- Zdjęcia w buckecie `landing`: strona experience'u `experience/<experience_id>/`, hub `<hub>/_hub/`, wspólna sekcja `shared/<id sekcji>/`.
- Cena nigdy nie jest kopiowana do sekcji. Przewodnicy (FA-A.33): na każdym rodzaju strony rysują się ci, których wybrano w sekcji, w jej kolejności; nieaktywny i ukryty się nie rysuje. Sekcja bez wyboru na stronie oferty (`kind = experience`) pokazuje przewodników oferty; na stronie pod `/<hub>/<slug>` (`kind = page`), także podpiętej do oferty, nie pokazuje nikogo. Strona z oferty i duplikat startują z przewodnikami zapisanymi na kopiowanej stronie, a sekcja bez wyboru na kopiowanej stronie oferty — z przewodnikami oferty; duplikat z inną ofertą startuje z przewodnikami tamtej oferty. Późniejsza zmiana w ofercie nie zmienia strony pod hubem. Nowy typ `offer_prices` ma tylko `eyebrow`, `heading`, `body`; wiersze czyta z oferty. Dostarcza go FA-7.13.
- Wspólna sekcja: wiersz `landing_sections` ma odwołanie zamiast treści, a własne tylko pozycję, widoczność i tło.

## Wejście na produkcję

Merge do `main` to deploy, więc gałęzie powstają równolegle, ale wchodzą **po jednej**:

1. FA-1.67 i FA-7.15 — w dowolnym momencie, nie zmieniają strony.
2. FA-7.11 — najpierw migracja na prod, potem merge.
3. FA-7.12 → FA-7.13 → FA-7.14. FA-7.13 może wejść przed 7.12; FA-7.14 zawsze po 7.12, bo usuwa z `/admin/hubs` kalendarz, który 7.12 przenosi.
4. FA-7.16, a po przeglądzie i przepięciu wszystkich stron FA-7.17.

Po każdym merge pozostałe tory robią `git fetch` i `git merge origin/main`, `supabase db reset` u siebie
i powtarzają testy. Zielone CI sprzed tego merge'u nie jest dowodem.

## Co robi tj

| Kiedy | Co |
|---|---|
| Fala 0 | akceptuje model danych FA-7.11 (jedyna decyzja o schemacie) i tabelę mapowania FA-7.15 |
| Po FA-7.11 | uruchamia `deploy-db.yml`, merguje, startuje fale 1 |
| Fala 1 | merguje po jednej według listy wyżej |
| FA-7.16 | akceptuje 2 strony wzorcowe, uruchamia skrypt zdjęć i migrację |
| Potem | z Krzychem przepina strony, Southland na końcu |
