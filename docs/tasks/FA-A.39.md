---
id: FA-A.39
title: Blog i opinie w nowym panelu — edytor z podglądem artykułu, opinie z Trustpilot wklejane ręcznie ze zdjęciem
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.39-blog-and-testimonials (code) · db/fa-a.39-testimonial-client (migration)
pr: 350, 352
depends_on: [FA-A.32]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 9
owner: tj
pipe: C
conflicts_with: [FA-A.41]
---

# FA-A.39 — Blog i opinie w nowym panelu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md`, `docs/02-data-model.md` (`testimonials`, `blog_posts`), `docs/05-agent-operations.md` §3
- `apps/web/src/actions/blog.ts`, `apps/web/src/lib/blog/`, `packages/db/src/blog-admin.ts` — zapis, reguły publikacji, dziennik zmian
- `apps/web/src/actions/testimonials.ts`, `apps/web/src/components/admin/testimonial-form.tsx`, `packages/db/src/testimonials.ts`
- `apps/web/src/app/api/cms-refresh/route.ts` — odświeżanie strony po zapisie z panelu
- `apps/admin/src/components/newsletters/` — wzór: edytor z podglądem w nowym panelu

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Blog i opinie klientów prowadzi się w nowym panelu, bez starego. Artykuł widać w gotowej postaci już w trakcie pisania, a opinia jest powiązana z klientem, którego dotyczy.

## Jak to ma wyglądać
Obraz zatwierdzony przez tj 2026-12-25 i uzupełniony tego samego dnia w prompcie zadania. Dla tj i Krzycha (admin i staff). Dwie nowe pozycje w menu: „Blog” i „Reviews”.

**Blog**
- Lista wpisów: tytuł, stan (Draft, Published), kategoria, data. „New post”.
- Edytor jak dziś: jedno pole tekstowe ze znacznikami Markdown i pola wpisu. Obok stoi gotowy artykuł, taki jak na stronie, zmieniający się w trakcie pisania. Na telefonie są dwie zakładki: Write i Preview.
- Podgląd pokazuje tytuł, zdjęcie, spis treści i tekst. Nie pokazuje menu strony, stopki ani „More from the Journal”.
- Tekst wklejony z AI działa od razu.
- „Publish” mówi, czego brakuje. Adres opublikowanego wpisu się nie zmienia. „Unpublish” działa zawsze.
- Wyjście z niezapisanymi zmianami pyta o potwierdzenie.

**Reviews** — formularz, w tej kolejności:
1. Skąd jest: „Trustpilot” albo „Sent to us directly”. Pole „Trustpilot link” jest tylko przy Trustpilot i jest wtedy wymagane.
2. „Review”: treść.
3. Imię, kraj, ocena.
4. „Client”: „find client”. Wybór klienta uzupełnia imię (nigdy nazwisko), kraj i wyjazd; każde można poprawić.
5. „Photo”: „Upload”, jedno zdjęcie. Układ wybiera się sam z kształtu zdjęcia: pionowe obok cytatu, poziome nad nim. W formularzu nie ma wyboru układu.
6. Pole wyboru: „The client agreed that we use this photo and text”.
7. „Show on the website”.

- Link i treść z Trustpilot kopiuje się ręcznie. Opinia przysłana bezpośrednio ma na stronie tę samą adnotację co dziś.
- Opinię można zapisać bez klienta; lista pokazuje wtedy „No client”. Opinia bez kraju wyjazdu jest ogólna, jak dziś.
- Bez zaznaczonej zgody opinii nie da się pokazać na stronie.
- Lista ma strzałki w górę i w dół. Strona pokazuje jedną opinię: pierwszą widoczną od góry dla danego kraju, a gdy jej nie ma, pierwszą ogólną. Nowa opinia trafia na koniec.
- W formularzu nie ma wewnętrznej notatki o zgodzie.

## Zakres
- [x] Odczyt bieżącego stanu: pliki z kontekstu, sposób rysowania artykułu na stronie, prod przez SELECT.
- [x] Migracja: opcjonalne powiązanie opinii z zapytaniem; usunięcie zapytania zostawia opinię bez powiązania. Osobny PR z typami i testem.
- [x] Zapis bloga i opinii przeniesiony do wspólnej warstwy; stary i nowy panel wołają ten sam kod, z tymi samymi regułami.
- [x] Jeden kod rysuje artykuł na stronie i w podglądzie.
- [x] Ekrany Blog i Reviews, pozycje w `sections.ts`, akcje z `requireStaff()`.
- [x] Wgrywanie zdjęć do istniejących bucketów, z typem sprawdzanym po zawartości.
- [x] Odświeżenie strony po zapisie, publikacji i wycofaniu.

## Gotowe, gdy
- [x] Test w przeglądarce: nowy wpis → podgląd → Publish → artykuł na stronie wygląda tak jak w podglądzie; Unpublish zdejmuje go ze strony.
- [x] Test: każdy z dzisiejszych opublikowanych wpisów daje w podglądzie ten sam HTML treści co strona publiczna.
- [x] Red proof: publikacja bez wymaganego pola, zmiana adresu opublikowanego wpisu i wklejony skrypt są odrzucane albo unieszkodliwione po stronie serwera.
- [x] Test w przeglądarce: opinia z linkiem, zdjęciem i klientem pojawia się na stronie w miejscu dzisiejszych opinii.
- [x] Red proof: link spoza trustpilot.com, opinia bez zgody ustawiona jako widoczna i plik niebędący zdjęciem są odrzucane.
- [x] Red proof: akcje odmawiają każdemu poza staff i admin; strona publiczna nie dostaje informacji, którego klienta dotyczy opinia.
- [x] Odczyt proda po migracji wklejony w PR z kodem; komendy z „Weryfikacji” i CI zielone na obu PR.

## Poza zakresem
- Automatyczne pobieranie z Trustpilot (decyzja tj; API jest płatnym dodatkiem).
- Wysyłka linku do Trustpilot po wyjeździe → FA-A.38. Statystyki opinii → FA-A.41.
- Średnia ocena, gwiazdki firmy i widżety Trustpilot na stronie.
- Zmiana wyglądu bloga i opinii na stronie publicznej. Edytor w stylu Worda albo z bloków (decyzja tj).
- Usunięcie ekranów ze starego `/admin`; stary panel znika osobnym zadaniem.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Przed scaleniem PR z migracją: opis zmiany prostymi słowami i zgoda tj. `db push` na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, uruchamia tj); agent go nie uruchamia.
- Kolejność: PR z migracją i wdrożenie na prod, dopiero potem PR z kodem (`docs/05-agent-operations.md` §3).
- Zadanie nie włącza na produkcji żadnej nowej opinii. Zanim tj włączy pierwszą, sprawdza zasady Trustpilot (niżej, „Decyzje techniczne”).
- **STOP, podgląd:** przed prośbą o review działający ekran na lokalnym serwerze, tj ogląda go i akceptuje.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
supabase db diff --local   # diff pusty
```

## Decyzje techniczne
- 2026-12-25 · Klienta wskazuje się przez zapytanie, a przewodnik wynika z zapytania. Nie ma osobnego pola przewodnika.
- 2026-12-25 · Zasady Trustpilot sprawdzone u źródła ([Legal Brand Guidelines, v2.0](https://corporate.trustpilot.com/legal/for-businesses/legal-brand-guidelines/feb-2023), [cennik](https://business.trustpilot.com/pricing)). Firma bez żadnego planu nie może pokazywać na stronie TrustScore ani Star Rating. Strony **nie rozstrzygają**, czy na darmowym planie wolno ręcznie skopiować treść opinii. Wymagają logo Trustpilot przy opiniach i linku do profilu. Pewną odpowiedź da sekcja „Showcase” na koncie firmowym albo sam Trustpilot.
- 2026-12-26 · Zapis bloga i opinii oraz ich reguły leżą w `@fa/db` (`blog-write`, `testimonials-write`, `shared/blog/editor`, `shared/testimonials`), obok istniejącego zapisu stron CMS. Oba panele wołają ten sam kod, a każda aplikacja najpierw sprawdza, kto woła. Odrzucone: `@fa/core`, bo zapis nie dotyczy zapytań i rozdzieliłby treści strony na dwa miejsca.
- 2026-12-26 · Podgląd to strona publicznej witryny w ramce (`/article-draft/preview`). Panel wysyła jej tekst przy każdej zmianie, a ona rysuje go tym samym kodem co artykuł. Ramkę wolno osadzić tylko panelowi. Dzięki temu ścieżki zdjęć i linków działają bez przeróbek. Odrzucone: przeniesienie komponentów do wspólnego pakietu (style strony i ładowanie zdjęć zostałyby skopiowane) i podgląd z zapisanego szkicu (zmieniałby się dopiero po zapisie).
- 2026-12-26 · Podgląd nie jest pomniejszany. W węższej ramce artykuł wygląda jak na stronie o tej szerokości, więc spis treści jest zwijany, jak na tablecie. Odrzucone: skalowanie do szerokości komputera, bo tekst byłby za mały do czytania.
- 2026-12-26 · Wgrane zdjęcie serwer otwiera, sprawdza po treści i zapisuje jako własną kopię JPG bez danych z aparatu, najwyżej 2000 px. Kształt zdjęcia jest w nazwie pliku, więc układ opinii wynika z pliku, a nie z tego, co przyśle przeglądarka. Odrzucone: sprawdzanie samych pierwszych bajtów, bo przepuszcza uszkodzone pliki.
- 2026-12-26 · Zdjęcie kwadratowe stoi obok cytatu, jak pionowe. Odrzucone: pas nad cytatem, bo ucina górę i dół kwadratu.
- 2026-12-26 · Listy bloga i opinii czyta teraz także rola staff (`requireStaff()`); zapis w starym panelu dalej wymaga admina.
- 2026-12-26 · Lokalnie strona podaje pliki z lokalnego magazynu pod własnym adresem, bo optymalizator zdjęć odrzuca adresy lokalne. Na Vercelu ta reguła się nie włącza.
- 2026-12-26 · Strona do testów przeglądarkowych pokazuje oferty w nowym układzie, jak na produkcji, bo tylko tam stoi opinia ze zdjęciem i źródłem.

## Notatki z realizacji

2026-12-25, odpowiedzi tj (z promptu zadania):
- Kolejność opinii ustawia się ręcznie, strzałkami.
- Opinie przysłane bezpośrednio do nas zostają możliwe, obok tych z Trustpilot.
- Układ zdjęcia wybiera się sam, z kształtu zdjęcia.

2026-12-26, decyzje tj po podglądzie na żywo:
- Podgląd obejrzany, bez uwag. Wygląd zostaje.
- Podgląd artykułu zostaje wąski, jak zbudowany: bez skalowania i bez przycisku pełnej szerokości.
- Zdjęcie kwadratowe zostaje obok cytatu.
- Migracja #350 może wejść na produkcję, po #349 (FA-A.38). tj merguje oba PR i sam uruchamia `deploy-db.yml`.
- PR #352 przyjęty.
