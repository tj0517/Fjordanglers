# Iceland pages + styl 3D — paczka do wdrożenia (6.12.2026)

Zawartość:

- `PAGES.md` — specyfikacja 4 stron Islandii (routing, kolejność sekcji, mapa, zdjęcia, zaślepki, zasady prawne).
- `STYLE.md` — system stylu (paleta, typografia, ramka 3D i kiedy jakiego koloru, bloki z ziarnem, komponenty) + tabela zmian do wprowadzenia na obecnych podstronach.
- `mockups/` — 4 makiety HTML (otwórz w przeglądarce). Źródło prawdy dla treści i kolejności sekcji.
- `assets/` — zdjęcia startowe do wgrania do Supabase Storage (seed). Na stronie każde zdjęcie jest podmieniane w `/admin`, nic nie jest na sztywno w kodzie.

Sugerowane miejsce w repo: `docs/design/iceland-2026-12/`.

## Kolejność pracy (proponowana)

0. **Model treści w panelu admina** (`PAGES.md` → „Edytowalność”): strony, sekcje, plany, sezony, wody, FAQ, opinie. Wszystkie teksty i zdjęcia z bazy — nic na sztywno poza formularzami i układem.
1. Globalny CSS: klasy `.b3d`, `.b3d-o`, `.b3d-cr` + komponenty z `STYLE.md` (przycisk główny, karta kroku, karta z ikoną, karta tripu, portret przewodnika, sekcja split, strzałki slidera).
2. Styl 3D na obecnych podstronach wg tabeli w `STYLE.md` §6.
3. Strony Islandii w kolejności: `/iceland/day-trips` → `/iceland/trips` → `/iceland/salmon-day` → `/iceland/multi-day`.
4. Mapa wód (MapLibre + GeoJSON z OSM).
5. Uzupełnienie zaślepek i wymiana zdjęć `PLACEHOLDER-*`.

Makiety mają treść wpisaną na sztywno tylko dlatego, że to makiety — w kodzie ma ona trafić do bazy jako dane startowe (seed), edytowalne w panelu.

Wdrażamy interaktywnie: agent buduje sekcję wg makiety, potem poprawki na żywej stronie.
