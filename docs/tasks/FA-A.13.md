---
id: FA-A.13
title: Import rozmów — eksporty WhatsApp, Instagram, Messenger, maile, iMessage, profile; przypięcie do ludzi
stage: A
status: todo
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.13-conversation-import
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 10
owner: tj
---

# FA-A.13 — Import rozmów do archiwum

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- tabele `messages` (rozmowy na żywo przy zapytaniach), `unmatched_messages`, `guide_contacts`, `guide_private` (telefon, WhatsApp, e-mail), `inquiries` (dane klientów)
- `whatsapp-bridge/` — dawne importery (`import-history.mjs`, `import-emails.mjs`) jako wzorzec parsowania i dopasowania; nie uruchamiać
- `apps/admin` — strażniki z FA-A.04

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Wszystkie rozmowy z przewodnikami i klientami w jednym archiwum w bazie, każda wiadomość przypięta do osoby (przewodnik, klient, nieznany). To jest wsad do bazy wektorowej (FA-A.14) i do wyciągania danych (FA-A.15). tj 17.12: „wszystkie rozmowy wgramy”.

## Jak to ma wyglądać
**Propozycja do zatwierdzenia przez tj przed startem.**
Strona „Import” w nowym panelu (dla `staff` i `admin`):
```
Import rozmów
[Wgraj plik]  WhatsApp (.txt/.zip) · Instagram (.zip/JSON) · Messenger (.zip/JSON) · Profil (.md)
-----------------------------------------------------------------------
chat_Josh.zip     WhatsApp   412 wiadomości   → Josh Hart (przewodnik)   ✓
inbox_ig.zip      Instagram  3 120 wiad., 58 rozmów  · 6 bez dopasowania [Przypisz]
```
Rozmowy bez dopasowania: lista z przyciskiem „Przypisz do…” (przewodnik / klient / pomiń).

**Stany:** ten sam plik wgrany drugi raz → „0 nowych wiadomości”; plik w nieznanym formacie → komunikat, nic nie zapisane; częściowy błąd → raport, które rozmowy weszły.

## Zakres
- [ ] Migracja: archiwum — źródła importu (plik, kanał, kto wgrał, kiedy, liczby) i wiadomości archiwalne (kanał, osoba po drugiej stronie: rodzaj + id, autor, czas, treść, załączniki jako metadane, skrót do deduplikacji). Osobno od `messages`, żeby nie mieszać archiwum z obsługą zapytań na żywo.
- [ ] Prywatny bucket na surowe pliki eksportów.
- [ ] Parsery: WhatsApp (eksport czatu .txt w zip), Instagram i Messenger (eksport „Pobierz informacje”, JSON), pliki profili `.md` przewodników (jako dokument źródłowy, nie wiadomość).
- [ ] Maile: kopia istniejących wiadomości e-mail z `messages` do archiwum (bez zmiany `messages`).
- [ ] iMessage: skrypt do uruchomienia przez tj na Macu, czytający `chat.db` i wysyłający do importu ten sam format co upload — agent go nie uruchamia.
- [ ] Dopasowanie do ludzi: telefon E.164, e-mail, nazwa konta; reszta do kolejki „bez dopasowania”.
- [ ] Deduplikacja: ponowny import tych samych wiadomości nic nie dodaje.

## Gotowe, gdy
- [ ] Testy parserów na zanonimizowanych próbkach każdego formatu (próbki w repo, bez prawdziwych danych).
- [ ] Red proof deduplikacji: drugi import tej samej próbki → 0 nowych wierszy (wynik wklejony).
- [ ] Red proof RLS: klient z kluczem publicznym → 0 wierszy archiwum; sesja `guide` → 0.
- [ ] Test dopasowania: wiadomość z numerem z `guide_contacts` trafia do właściwego przewodnika.
- [ ] `pnpm turbo run typecheck lint test build` zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- Wektory → FA-A.14. Wyciąganie pól → FA-A.15. Skrzynka na zrzuty ekranu i bieżący import z kanałów → poza planem.
- Wgrywanie prawdziwych eksportów na prod — robią tj i Krzychu po wdrożeniu.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj).
- Prawdziwe rozmowy nie trafiają do repo, logów CI ani raportu agenta.
- Jeśli eksport którejś platformy ma inny format niż opisany w dokumentacji — STOP i raport z przykładową strukturą (bez treści).

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-19 · Archiwum jako osobne tabele, nie `messages` · `messages` napędza silnik zapytań i fazy; tysiące historycznych wiadomości bez zapytania rozjechałyby liczby i wątki.
- 2026-12-19 · Formaty i sposób wgrywania rozstrzyga technika (tj 17.12) — eksporty natywne platform, bez pośredników.

## Notatki z realizacji
- 2026-12-17, tj: K1 rusza od kompletu, wszystkie kanały wgrywają tj i Krzychu.
