---
id: FA-A.16
title: Zarządzanie przewodnikiem — opcje z aplikacji, umowa z dowodem, pliki
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.16-guide-management
depends_on: [FA-A.11]
pr: [304, 308, 309]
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
- 2026-12-21 · Wgrywanie przez podpisany URL na jeden obiekt (wzorzec FA-7.19), potem akcja „finish” czyta z Storage faktyczny rozmiar i typ i dopiero zapisuje wiersz; niezgodny plik jest usuwany · plik nie przechodzi przez server action (limit 1 MB), a serwer i tak decyduje · odrzucono: `bodySizeLimit` 25 MB w akcjach.
- 2026-12-21 · Tabela `guide_files` (lista + kto wgrał) i funkcje bazy z audytem w tej samej transakcji · lista i audyt bez czytania Storage, wzorzec A.10 · odrzucono: lista z `storage.list()` i audyt osobnym zapytaniem.
- 2026-12-21 · Dowód umowy ustawiany funkcją `guide_file_set_proof` (wewnątrz `guide_field_add`/`guide_field_correct`), a usunięcie pliku wycofuje go `guide_field_withdraw` w tej samej transakcji · ścieżka zapisu A.10, bez okna, w którym pole wskazuje nieistniejący plik · odrzucono: składanie w TypeScripcie.
- 2026-12-21 · Kolejność przy usuwaniu: najpierw wiersz + audyt (+ dowód), potem obiekt · obiekt bez wiersza nie jest nigdzie widoczny; wiersz bez obiektu byłby · odrzucono: obiekt najpierw.
- 2026-12-21 · Polityki `storage.objects`: dwie RESTRICTIVE (anon tylko po buckecie; authenticated przez `is_panel_staff()`, SECURITY DEFINER) + jedna permisywna dla admin/staff · jedna restrykcyjna z funkcją dla anon łamała każdy anonimowy odczyt Storage w każdym buckecie (złapane testem) · odrzucono: blokadę wszystkich sesji jak w message-attachments (prompt: admin i staff czytają i piszą).
- 2026-12-21 · Nazwa pliku z `..`, ukośnikiem, `\`, `/`, `~`, literą dysku lub znakiem sterującym jest odrzucana, nie naprawiana; reszta czyszczona jak w FA-7.19; ścieżka `<guide id>/<8 hex>-<nazwa>`, sprawdzana też przez CHECK w bazie · surowsza opcja.
- 2026-12-21 · Kod zaproszeń i linków kalendarza (tokeny, wydanie, cofnięcie, podsumowanie konta, status kalendarza) w `@fa/db/guides/app-tokens` i `app-access`; stary panel woła to samo z `requireAdmin()`, nowy z `requireStaff()` · reguła 9 i „przenieś, nie kopiuj” · odrzucono: `@fa/core` (to są same odczyty/zapisy bazy).
- 2026-12-21 · Link (zaproszenie, kalendarz) buduje panel z adresem strony `publicSiteUrl()` · strona obsługuje `/invite` i `/connect-calendar`.
- 2026-12-21 · Push „on”, gdy login przewodnika ma choć jedną subskrypcję w `guide_push_subscriptions` · jedyne źródło tej informacji.
- 2026-12-21 · Sekcje APP, FILES, PHOTOS na końcu karty, dowód jako wiersz „Proof” w grupie Agreement; licznik pól listy (`GUIDE_CARD_KEYS`) bez zmian · nie zmienia tego, co lista pokazuje dziś.
- 2026-12-21 · Zdjęcia: JPG/PNG/WebP do 25 MB, ścieżka `guide-photos/<guide id>/<uuid>.<ext>`; plik zdjęcia usuwany tylko, gdy żaden inny wiersz `guide_photos` go nie wskazuje · zgodnie z bucketem i decyzją tj „Warn, then remove”.
- 2026-12-21 · Podgląd pliku: podpisany URL na 5 minut, otwierany w nowej karcie · „ważny kilka minut” z promptu.

- 2026-12-21 · Kontrola „inne buckety działają” w teście bazy na własnym buckecie z polityką odczytu, zapytanie tylko po nazwie · `guide-photos` robi `config.toml` (Storage API), którego CI nie ma, a stała `bucket_id` pozwala Postgresowi wyciąć politykę i błąd anon by nie wyszedł; pokazane czerwone ze starą polityką anon · odrzucono: `guide-photos`, `archive-uploads` (jego restrykcyjne `false` też wycina sprawdzenie).
- 2026-12-21 · e2e obszarów centruje mapę przed najechaniem · karta ciągnie się teraz pod cennikiem (Aplikacja, Pliki, Zdjęcia), więc po przeładowaniu przywrócone przewijanie zostawiało mapę nad ekranem (y = −73); na stronie z main test przechodzi · odrzucono: zmiana kolejności sekcji karty.

- 2026-12-21 · Sprawdzenie kalendarza: nowa trasa strony `GET /api/calendar-connect-status` (Bearer `PANEL_SITE_SECRET`, jak deposit-link-off) odpowiada tylko `{ available }` z `calendarLinkKey()`; akcja pyta przed wydaniem linku, a brak odpowiedzi strony też nie wydaje linku · klucz jest tylko na stronie i tak ma zostać · odrzucono: `CALENDAR_LINK_KEY` w projekcie panelu (drugi właściciel sekretu).

## Notatki z realizacji
- 2026-12-16, tj: każdy przewodnik ma własny folder w Supabase (zdjęcia, status umowy, może dowód podpisania; bez wideo na razie); aplikacja przewodników bez zmian.
- 2026-12-21, tj (obraz ekranu zatwierdzony): sekcje APP / AGREEMENT / FILES / PHOTOS na karcie przewodnika — jak w prompcie zadania.
- 2026-12-21, tj: «delete» zdjęcia — „Warn, then remove”: karta pokazuje strony, które używają zdjęcia (strony doświadczeń: hero/galeria, avatar/okładka przewodnika), i pyta o potwierdzenie; po „tak” zdjęcie i jego plik znikają, a te strony pokazują pusty obraz, dopóki ktoś nie wybierze innego. (Odczyt prod 2026-12-21: 103 ze 190 zdjęć jest użytych na stronach.)
- 2026-12-21, tj: przewodnik z podpiętym kontem — przycisk zaproszenia ukryty („Hide when linked”); pole e-mail i «Create invite link» tylko dla przewodnika bez konta. Reguły zaproszeń bez zmian.
- 2026-12-21, tj (review, runda 1): podgląd na żywo obejrzany — karta przyjęta, jak jest, łącznie z wierszem Proof w stylu pozostałych pól umowy i ostrzeżeniem przy usuwaniu zdjęcia, które wymienia używające go strony.
- 2026-12-21, tj: dziura zapisu w `guide-photos` zamykana w tym zadaniu (zakres poszerzony przez tj).
- 2026-12-21, tj: «New calendar link» — panel najpierw sprawdza, czy łączenie kalendarza działa na stronie; jeśli nie, przycisk mówi zespołowi, że kalendarz jest niedostępny, i link nie powstaje.
- 2026-12-21, tj: #304 — tj scala i uruchamia `deploy-db.yml` na jego commicie scalenia.
- 2026-12-21: migracja #304 przemianowana `20261221120000` → `20261221160000`: wersja 20261221120000 to na prod `fa_a29_post_deposit_care` (#303, scalone po otwarciu #304); bez tego `deploy-db.yml` uznałby migrację FA-A.16 za zastosowaną.
- 2026-12-21, tj: review OK (#304, #308, #309). All acceptance criteria proven: e2e upload → guide folder → agreement proof → audit row with the person; storage red proofs (anon, angler, another guide's session, loosened policy) and action guards; card screenshots in docs/proofs/FA-A.16/; live preview seen and accepted. Migrations 20261221160000 and 20261221170000 applied on prod (deploy-db.yml runs 50848252488 and 50889669408) and read back. Scope widened by tj: guide-photos upload hole closed (#309) and the calendar-link availability check. CI evidence for the code is 9d2826b3 (all green); 75a705e2 differs only by the task file, its db failures are unrelated CI flakes — tj merges on the green code run.
