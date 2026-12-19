---
id: FA-A.31
title: Nowa strona pod hubem — z experience, pusta albo duplikat; przekierowanie 301 ze starego adresu oferty
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.31-hub-page-from-experience
depends_on: [FA-A.30]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
---

# FA-A.31 — Nowa strona pod hubem z experience

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `docs/tasks/FA-A.30.md` — sekcja Oferty i kolumna `location`
- `docs/tasks/_cms-tory.md` — kontrakt stron (`kind`, `experience_id`, `offer_prices` czyta ceny z oferty, zdjęcia w buckecie `landing`)
- `apps/web/src/actions/experience-cms.ts` — dzisiejsze tworzenie strony experience z oferty
- `apps/web/src/app/(hub)/[destination]/[page]/page.tsx` — publiczna trasa `/<hub>/<slug>`
- `packages/db/src/shared/redirects/page-moves.ts` + `apps/web/src/proxy.ts` — jak działają dziś przekierowania na strony z sekcji (tylko gdy cel jest widoczny)
- `apps/web/src/app/sitemap.ts`

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
W sekcji Oferty można tworzyć dowolną liczbę stron `/<hub>/<slug>` pod istniejącym hubem i budować je jak
strony Islandii (przewodnicy, cennik, formularz, reszta sekcji). Tym narzędziem tj i Krzychu ręcznie
przeniosą istniejące strony experience — osobnego zadania na masowe przeniesienie nie ma (tj 19.12).

## Jak to ma wyglądać
Przycisk „Nowa strona” w hubie → trzy sposoby:
1. **Z experience** — wybór oferty z tego kraju; strona dostaje kopię sekcji strony experience tej oferty
   (albo zestaw domyślny, gdy oferta strony nie ma), podpiętą ofertę (ceny w `offer_prices` czytane z oferty, nie kopiowane),
   adres podpowiedziany ze sluga oferty, lokalizację podpowiedzianą z `region`.
2. **Pusta** — zestaw domyślnych sekcji.
3. **Duplikat** istniejącej strony.
Nowa strona jest ukryta, dopóki ktoś jej nie opublikuje.

Gdy strona utworzona z oferty zostanie opublikowana, stary adres `/experiences/<slug oferty>` odpowiada 301 na `/<hub>/<slug>`
(z zachowaniem UTM). Ukrycie strony przywraca stary adres — redirect nigdy nie prowadzi na ukrytą stronę.

## Zakres
- [ ] Odczyt bieżącego stanu: sekcje stron experience vs stron Islandii (typy sekcji), kontrakt `kind`/`experience_id`, constraint `landing_pages_experience_id_key`.
- [ ] Migracja: strona `kind='page'` może wskazywać ofertę, z której powstała (kolumna np. `source_experience_id`, najwyżej jedna opublikowana strona na ofertę); constraint pokazany na czerwono.
- [ ] Akcje (`requireStaff()`): utwórz z experience / pustą / duplikat; walidacja sluga (unikalny w hubie, bez kolizji z istniejącymi trasami pod `/<hub>/`); zdarzenie/audit jak przy innych zapisach CMS.
- [ ] Przekierowanie 301 w `proxy.ts` z bazy (cel z bazy, nigdy z żądania); sitemap pokazuje nowy adres zamiast starego; linki do oferty w ofertach i formularzach prowadzą na nowy adres, gdy strona jest opublikowana.
- [ ] Po potwierdzeniu tj, że Oferty działają w nowym panelu: stare ekrany CMS w `apps/web` (`/admin/pages`, `/admin/hubs`, `/admin/experiences` — edytor stron) usunięte w tym PR (reguła 9).

## Gotowe, gdy
- [ ] Test e2e: z oferty Patagonii powstaje strona, dodany przewodnik w `guide_portraits`, publikacja → `/patagonia/<slug>` działa, `/experiences/<slug>?utm_source=x` odpowiada 301 z zachowanym UTM; ukrycie strony → stary adres znów działa.
- [ ] Próba drugiej opublikowanej strony z tej samej oferty odrzucona (na czerwono).
- [ ] Sitemap przed i po (diff wklejony).
- [ ] Typecheck/lint/test/build zielone.

## Poza zakresem
- Tworzenie hubów z panelu. Masowe przeniesienie 29 stron experience (robione ręcznie tym narzędziem).
- Zmiany w samych typach sekcji.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj).
- Usunięcie starych ekranów CMS dopiero po potwierdzeniu tj.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
```

## Notatki z realizacji
- 2026-12-19, tj: strony ofert idą pod `/kraj/slug` z przekierowaniami ze starych adresów; nowy hub z panelu niepotrzebny; istniejące strony experience przenoszone ręcznie tym narzędziem zamiast osobnego zadania.
