---
id: FA-A.12
title: Obszary działania na mapie, cennik przypięty do obszaru
stage: A
status: todo
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-core
branch: feat/fa-a.12-guide-areas
depends_on: [FA-A.11]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 5
owner: tj
---

# FA-A.12 — Obszary działania na mapie

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- `apps/web` — `leaflet`, `react-leaflet`, `leaflet-draw` już są w zależnościach; `components/trips/location-picker-map.tsx` i `map_waters` (kolumna `geometry`, PostGIS) jako wzorzec
- FA-A.10, FA-A.11 — cennik i karta przewodnika

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Krzychu rysuje na mapie obszar albo kilka obszarów, w których przewodnik działa, i przypina do nich pozycje cennika. Obszar ma nazwę, którą bot dostaje jako nazwę regionu.

## Jak to ma wyglądać
**Propozycja do zatwierdzenia przez tj przed startem.**
Na karcie przewodnika sekcja „Obszary”: mapa, przycisk „Rysuj obszar”, wielokąt, nazwa obszaru. Lista obszarów pod mapą. W cenniku pole „obszar” staje się wyborem z tej listy (albo „wszystkie”).

**Stany:** brak obszarów → mapa wycentrowana na kraju przewodnika; usunięcie obszaru z przypiętymi pozycjami cennika → pytanie, pozycje wracają do „wszystkie”.

**Czego nie będzie:** sprawdzania przez bota, czy nocleg klienta leży w obszarze (geokodowanie — osobne zadanie poza planem), płatnego dostawcy map.

## Zakres
- [ ] Migracja: tabela obszarów (przewodnik, nazwa, `geometry(MultiPolygon, 4326)`, kto i kiedy); klucz obcy z pozycji cennika.
- [ ] Rysowanie i edycja wielokąta (Leaflet + leaflet-draw, kafelki OSM), zapis przez `@fa/db`.
- [ ] Przypięcie pozycji cennika do obszaru.
- [ ] RLS jak w FA-A.10.

## Gotowe, gdy
- [ ] Test e2e: narysowanie obszaru, nadanie nazwy, przypięcie pozycji cennika → po odświeżeniu obszar i przypięcie są.
- [ ] Red proof: zapis geometrii, która nie jest wielokątem → odrzucony.
- [ ] Zrzut w `docs/proofs/FA-A.12/`; `pnpm turbo run typecheck lint test build` zielone; `db reset` i `db diff --local` czyste.

## Poza zakresem
- Bot sprawdzający obszar → poza planem (tj 17.12). Obszary dla lokalizacji → FA-A.17, jeśli tj zechce.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj).

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-19 · Leaflet + OSM, bez płatnego dostawcy · biblioteki już są w repo, skala to kilkadziesiąt przewodników.

## Notatki z realizacji
- 2026-12-17, tj: „zaznaczyć obszar na mapie, w jakim on działa… pod bota też”; cennik przypięty do rejonu „byłoby genialnie”.
