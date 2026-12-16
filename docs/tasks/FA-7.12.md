---
id: FA-7.12
title: Wspólne sekcje i kalendarze sezonu w panelu — jedna treść na wybranych stronach CMS, edycja w jednym miejscu
stage: 7
status: review
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-7.12-shared-sections
pr: 255
depends_on: [FA-7.11, FA-1.67]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h:
owner: tj
---

# FA-7.12 — Wspólne sekcje i kalendarze sezonu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/tasks/_cms-tory.md` — twój tor, pliki, których jesteś właścicielem, i kontrakt z innymi torami
- `docs/tasks/FA-7.11.md` — schemat i odczyt wspólnych sekcji oraz kalendarzy, już gotowe
- `src/lib/landing/section-types.ts`, `src/lib/landing/editor.ts` — schematy i walidacja
- `src/actions/landing.ts`, `src/actions/hub-season-calendar.ts`, `src/actions/storage-picker.ts` — zapis, audyt, reguła „tylko własna biblioteka zdjęć”
- `src/app/admin/pages/**`, `src/components/admin/landing/**`, `src/components/admin/hub-season-calendar-form.tsx` — panel

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Ta sama treść bywa potrzebna na kilku stronach, ale nie na wszystkich: „How booking works” na każdej
stronie, kalendarz sezonu tylko na stronach z tego samego regionu. Dziś kopiuje się ją ręcznie
i kopie się rozjeżdżają. Po tym zadaniu admin zapisuje sekcję jako wspólną, wstawia ją na wybrane strony
i poprawia w jednym miejscu. Kraj może mieć kilka kalendarzy (np. Bariloche i Magallanes w Patagonii),
a strona wybiera swój.

## Zakres
- [ ] Odczyt bieżącego stanu (do raportu): sekcje o identycznej treści na prod (na 2026-12-15: „How booking works” na 4 stronach, „Included / Not included” na 2 — sprawdzić, nie ufać); lista typów, których nie można współdzielić (formularze, `offer_summary`, `offer_prices`, inne zależne od strony lub oferty).
- [ ] Panel `/admin/pages/shared`: lista wspólnych sekcji (nazwa, typ, „Używana na: …” z linkami), tworzenie, edycja, usuwanie nieużywanych.
- [ ] Na stronie: „Dodaj wspólną sekcję”, „Zapisz jako wspólną” dla istniejącej, „Odłącz” (strona dostaje własną kopię razem ze zdjęciami i dalej żyje osobno). Własne na stronie: pozycja, widoczność, tło.
- [ ] Edytor wspólnej sekcji mówi przed zapisem, ile i które strony zmieni. Zapis odświeża cache wszystkich tych stron i zostawia wpis w `audit_log`.
- [ ] Kalendarze sezonu w tym samym miejscu: wiele na hub, nazwa, jeden domyślny; na stronie wybór kalendarza. Kalendarz Islandii zostaje domyślnym bez zmiany treści. Blok kalendarza w `/admin/hubs` zostaje, usuwa go FA-7.14.
- [ ] Zdjęcia wspólnych sekcji we własnym folderze według kontraktu.

## Gotowe, gdy
- [ ] Test i zrzuty: zmiana tekstu wspólnej sekcji wstawionej na 2 z 3 stron zmienia te 2 strony, trzecia bez zmian.
- [ ] Test: po „Odłącz” zmiana wspólnej sekcji nie zmienia odłączonej strony, a usunięcie wspólnej nie zabiera jej zdjęć.
- [ ] Red proof: usunięcie używanej wspólnej sekcji i zapis typu z listy wykluczonych odrzucone z powodem; nie-admin odrzucony w każdej nowej akcji.
- [ ] Test: dwie strony jednego huba z różnymi kalendarzami pokazują różne miesiące i gatunki; strona bez wyboru pokazuje domyślny.
- [ ] 4 strony Islandii renderują ten sam HTML przed i po (diff wklejony).
- [ ] CI na head PR zielone — lista wklejona; w raporcie `scripts/lane.sh status A`.

## Poza zakresem
- Schemat i odczyt → FA-7.11. Strony experience'ów → FA-7.13; huby → FA-7.14.
- Wersje, szkice i planowanie publikacji sekcji.
- Wspólne sekcje z wyjątkami per strona („ta sama, ale z innym nagłówkiem”) — od tego jest „Odłącz”.
- Zamiana istniejących sekcji Islandii na wspólne — robi admin w panelu po wdrożeniu.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Tor nie zmienia schematu. Jeśli brakuje kolumny, tabeli albo zmiany w pliku innego toru — STOP i pytanie do tj.
- Przed otwarciem PR i po każdym merge innego toru: `git merge origin/main`, `supabase db reset` u siebie, testy od nowa.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm knip && pnpm test run && pnpm build
```

## Notatki z realizacji
- 2026-12-15, tj: CMS ma od razu uwzględniać sekcje współdzielone między niektórymi podstronami, nie wszystkimi — na przykład kalendarz w danym kraju.
- 2026-12-16, tj (STOP lista wykluczeń — zatwierdzona): nie można współdzielić `inquiry_form`, `plan_form`, `suggestion`, `offer_summary`, `offer_prices` (po nazwie, typ z toru B). `trip_cards`, `sample_plans`, `where_when`, `testimonial`, `guide_portraits` zostają współdzielalne.
- 2026-12-16, tj (1b): lista blokująca (A). Reguła w komentarzu przy liście: blokujemy typ, gdy jego zapisana treść należy do jednej strony albo jednej oferty; typ, który czyta dane na żywo ze strony, na której stoi, można współdzielić. Wiersz w deferred-tasks z tą regułą dla torów B i C.
- 2026-12-16, tj (2): odmowa (A) — nie wolno usunąć ani odznaczyć domyślnego kalendarza, dopóki hub ma kalendarze, ani usunąć jedynego kalendarza huba. Dodatek: usunięcie niedomyślnego kalendarza wybranego przez stronę też odrzucone, z listą stron (FK `ON DELETE SET NULL` po cichu przełączyłby stronę na domyślny); red proof. Zmiana domyślnego zmienia wszystkie strony bez wyboru — przed zapisem panel pokazuje, ile i które; przełączenie nigdy nie zostawia huba bez domyślnego, nawet gdy drugi zapis padnie (test). Bez zmiany schematu; jeśli potrzebna — STOP.
- 2026-12-16, tj (review PR #255 — przyjęte z jedną poprawką w tym PR): pusty kalendarz nie może wygasić strony. Pusty = picker miesięcy się nie rysuje (brak miesięcy albo brak gatunku ze zdjęciem). Odmowa z powodem: `setDefaultSeasonCalendar` na pusty, `setLandingPageSeasonCalendar` na pusty, `saveSeasonCalendar`, który opróżniłby kalendarz rysowany przez strony (wybrany albo domyślny; strony wymienione). Zapis pustego kalendarza, którego nie rysuje żadna strona, dozwolony; pierwszy kalendarz huba może startować pusty jako domyślny; `saveHubSeasonCalendar` bez zmian (usuwa go FA-7.14).
