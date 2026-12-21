---
id: FA-A.16
title: Zarządzanie przewodnikiem — opcje z aplikacji, umowa z dowodem, pliki
stage: A
status: in_progress
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.16-guide-management
depends_on: [FA-A.11]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 7
owner: tj
---

# FA-A.16 — Zarządzanie przewodnikiem

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (każda mutacja ma strażnika; każda zmiana stanu emituje zdarzenie)
- `docs/03-conventions.md`, `docs/02-data-model.md` — konwencje kodu, migracji i model danych
- `docs/05-agent-operations.md` §3 — bramki STOP przy migracjach
- tabele aplikacji przewodników: `guide_invites`, `guide_calendar_connections`, `guide_calendar_connect_links`, `guide_push_subscriptions`, `guide_unavailable_dates`, `guides.calendar_mode`, `guides.calendar_disabled`; `guide_photos`, `guide_images`
- stary panel: ekrany przewodnika w `apps/web/src/app/admin` — jakie akcje dziś istnieją (zaproszenie, kalendarz)
- FA-A.10 (pola umowy), FA-A.11 (karta)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Całe prowadzenie przewodnika w jednym miejscu: opcje z aplikacji przewodników, umowa z dowodem podpisania i pliki przewodnika w jego własnym folderze w Supabase.

## Jak to ma wyglądać
**Obraz ekranu do zatwierdzenia przez tj przed startem** (ustalone 17.12: pokazuję go przed startem zadania).
Propozycja: na karcie przewodnika trzy dodatkowe sekcje:
```
Aplikacja        zaproszenie: wysłane 29.11 · konto: aktywne · push: włączony
                 kalendarz: Google, zsynchronizowany 2 h temu   [Wyślij nowy link]
Umowa            zaakceptowana · 12.11 · WhatsApp · dowód: umowa_jan.pdf [podgląd]
Pliki            [Wgraj]  portret.jpg · umowa_jan.pdf · licencja_2027.pdf
```

**Czego nie będzie:** zmian w samej aplikacji przewodników (tj 16.12: zostaje bez zmian), wideo, Stripe Connect (wstrzymane).

## Zakres
- [ ] Odczyt i akcje z aplikacji przewodników dostępne dziś w starym panelu, przeniesione do karty (przez `@fa/core`, nie kopią kodu).
- [ ] Prywatny bucket z folderem per przewodnik; wgrywanie, lista, podgląd przez podpisany link; RLS na `storage.objects` dla `admin`/`staff`.
- [ ] Umowa: pole dowodu z FA-A.10 wskazuje plik z folderu.
- [ ] Zdjęcia przewodnika (`guide_photos`) widoczne i zarządzane z karty.

## Gotowe, gdy
- [ ] Test e2e: wgranie pliku jako dowodu umowy → plik w folderze przewodnika, pole umowy wskazuje plik, zdarzenie z osobą.
- [ ] Red proof storage: klient z kluczem publicznym i sesja `guide` innego przewodnika → brak dostępu do pliku.
- [ ] Zrzut karty w `docs/proofs/FA-A.16/`; `pnpm turbo run typecheck lint test build` zielone.

## Poza zakresem
- Zmiany w aplikacji przewodników. Stripe Connect (FA-M.17–M.22 wstrzymane). Wideo.

## Bramki STOP
- Brak zatwierdzonego obrazu ekranu → nie startuj.
- `db push` na prod wyłącznie przez `deploy-db.yml`.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne

## Notatki z realizacji
- 2026-12-16, tj: każdy przewodnik ma własny folder w Supabase (zdjęcia, status umowy, może dowód podpisania; bez wideo na razie); aplikacja przewodników bez zmian.
- 2026-12-21, tj (obraz ekranu zatwierdzony): sekcje APP / AGREEMENT / FILES / PHOTOS na karcie przewodnika — jak w prompcie zadania.
- 2026-12-21, tj: «delete» zdjęcia — „Warn, then remove”: karta pokazuje strony, które używają zdjęcia (strony doświadczeń: hero/galeria, avatar/okładka przewodnika), i pyta o potwierdzenie; po „tak” zdjęcie i jego plik znikają, a te strony pokazują pusty obraz, dopóki ktoś nie wybierze innego. (Odczyt prod 2026-12-21: 103 ze 190 zdjęć jest użytych na stronach.)
- 2026-12-21, tj: przewodnik z podpiętym kontem — przycisk zaproszenia ukryty („Hide when linked”); pole e-mail i «Create invite link» tylko dla przewodnika bez konta. Reguły zaproszeń bez zmian.
