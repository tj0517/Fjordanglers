---
id: FA-7.02
title: Panel `/admin/pages` — edycja strony i sekcji, kolejność, pokaż/ukryj, tło z listy, „Podmień zdjęcie” (alt, kadr), audit_log
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-7.02-admin-pages
pr: 228
depends_on: [FA-7.01]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 10
owner: tj
---

# FA-7.02 — Panel `/admin/pages`

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (zwłaszcza 3, 4)
- `docs/03-conventions.md` — konwencje kodu
- `docs/design/iceland-2026-12/PAGES.md` §„Edytowalność w panelu admina” — wymagania panelu
- `docs/tasks/FA-7.01.md` — model, rejestr typów sekcji i schematy zod
- `src/app/admin/hubs/*` + akcje edytora hubów (FA-1.85) i `src/app/admin/blog/*` (FA-1.84) — **wzór**: `requireAdmin()`, zapis service role, `audit_log` per zapis, rewalidacja
- `src/components/admin/multi-image-upload.tsx` (+ test) — istniejący upload zdjęć
- `docs/04-open-questions.md` O-41 — biblioteka zdjęć per strona

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Tj i wspólnicy zmieniają każdy tekst, zdjęcie, cenę, kolejność i widoczność na stronach z sekcji bez PR-a i deployu. Formularz sekcji wynika z rejestru typów (jeden schemat zod — ten sam waliduje odczyt i zapis), więc nowy typ sekcji z FA-7.04+ dostaje edytor bez pisania osobnego formularza. Zmiana widoczna na stronie najpóźniej po rewalidacji (≤ 60 s albo od razu przez `revalidatePath`).

## Zakres
- [ ] Odczyt stanu: edytor hubów i bloga (wzór akcji, audytu, rewalidacji), upload zdjęć, rejestr typów z FA-7.01.
- [ ] `/admin/pages`: lista stron (hub, slug, widoczność, ostatnia zmiana); edycja pól strony (SEO, H1, opis, galeria hero, CTA, `visible`).
- [ ] Edycja sekcji: dodaj sekcję z listy typów, zmień kolejność, pokaż/ukryj, usuń (z potwierdzeniem), tło z listy (`background`), pola typu + lista elementów (`items`) generowane ze schematu typu.
- [ ] Zdjęcia: każde pole zdjęcia ma „Podmień” (upload do bucketu `landing/<hub>/<page>/…`), `alt` obowiązkowy, punkt kadrowania (object-position) z podglądem.
- [ ] Akcje serwerowe: `requireAdmin()` przed każdym zapisem, walidacja zod typu, jeden wiersz `audit_log` na zapis, rewalidacja strony.
- [ ] Link „Podgląd” do `?preview=1` (FA-7.01) przy ukrytej stronie.

## Gotowe, gdy
- [ ] Zrzuty: lista stron, edycja strony, edycja sekcji z listą elementów, podmiana zdjęcia z kadrem — wklejone.
- [ ] Test akcji: zapis bez admina odrzucony (red proof); zapis z `items` niezgodnymi ze schematem typu odrzucony z komunikatem przy polu (red proof); zdjęcie bez `alt` odrzucone (red proof).
- [ ] Test: zmiana kolejności i ukrycie sekcji zmieniają kolejność/obecność na stronie (render lub `curl` po rewalidacji) — wklejone.
- [ ] Każdy zapis tworzy wiersz `audit_log` — test lub SELECT na lokalnym stacku wklejony.
- [ ] `grep -n '\.from(' src/app/admin/pages` pusty (reguła 3).
- [ ] CI na head PR zielone — lista wklejona.

## Poza zakresem
- Nowe typy sekcji i ich komponenty publiczne → FA-7.04, 7.06–7.08 (tam też wpisy rejestru, które ten panel podchwyci).
- Tworzenie nowych hubów, zmiany `destination_hubs` → nie w tym planie.
- Biblioteka zdjęć globalna (O-41 = per strona).
- Mapa wód i edycja GeoJSON → FA-7.05.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Stan bazy ustalasz bieżącym odczytem, nigdy z pamięci, notatek ani pliku typów.
- Jeśli potrzebna jest migracja (np. kolumna kadru, polityka Storage): `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod (`docs/05-agent-operations.md` §3). Przed zmianą polityk Storage pokaż SQL i czekaj.

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test
grep -rn '\.from(' src/app/admin/pages
```

## Notatki z realizacji
- **2026-12-06, tj (/wf-plan „strony Islandii”):** panel konieczny przed włączeniem pierwszej strony — tj podmienia w nim zaślepki i zdjęcia `PLACEHOLDER-*`.
- **2026-12-06, tj (wf-task):** uploads to "landing" via a signed upload URL issued by a server action after requireAdmin() — STOP with proof before building it, no policy loosening; local Supabase host allowed in images.remotePatterns in development only (closes the FA-7.01 deferred row); every save revalidates CACHE_TAG_LANDING (from the FA-7.01 review).
- **2026-12-06, tj (STOP, signed upload):** option A — signed upload URLs approved, 2-hour lifetime accepted (fixed by Supabase: `SIGNED_UPLOAD_URL_EXPIRATION_TIME=7200`, `expiresIn` in the request ignored). Conditions: (1) the URL is issued only after the admin has picked a file, right before the upload — never on editor load; (2) upsert is false — shown in the token claims or by a red proof that a second upload to the same path is refused. Option B (periodic cleanup of unreferenced files in `landing`) logged in `docs/deferred-tasks.md`, not built.
- **2026-12-06, tj (no type with items):** option A — the item editor is proven with a test-only section type (items + a photo per item): red proof for bad items with a field-level message, plus a form test of add/remove/move. The production registry stays `rich_text` only. The "section edit with an item list" screenshot moves to FA-7.04 (appended to its "Gotowe, gdy" in this PR).
- **2026-12-06, tj (wf-review):** accepted. Proven: requireAdmin red proofs on all actions (incl. guard-removed control), bad items / missing alt / non-admin upload URL refused, real Storage proof (signed URL ok, upsert=false, 409 on overwrite, 403 plain browser upload), immediate public change after save on a production build (updateTag; control write stayed cached), 5 saves = 5 audit_log rows, next.config local images dev-only, CI green on df13666; screenshots checked by tj. Follow-up candidate: verify hub/blog saves for the one-request-late revalidateTag behaviour (deferred FA-7.02).
