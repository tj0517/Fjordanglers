---
id: FA-1.99
title: Strona oferty v2 na mobile — bez kalkulatora w treści, dolny pasek w nowym stylu otwiera krok 1, formularz w nowych kolorach
stage: 1
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-1.99-mobile-offer-cta
pr: 223
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 5
owner: tj
---

# FA-1.99 — Strona oferty v2 na mobile: jedno CTA w treści, nowy dolny pasek, formularz w nowym stylu

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `src/app/experiences/[slug]/_v2/ExperienceV2.tsx` — układ strony; kalkulator na mobile (`<div className="mt-6 md:hidden"><OfferWidget {...widget} /></div>`), kolumna desktopowa (`calendarBeside`), pasek (`<OfferMobileBar><OfferWidget {...widget} compact /></OfferMobileBar>`)
- `src/components/experience-v2/offer-widget.tsx` — karta (`fixed`/`custom`) i wariant `compact` (`fixed-compact`/`custom` w pasku); `openWizard` → `wizard.startFromWidget(...)`; `CurrencyPicker`, `WhatsAppLine`, `PriceHeader`, `cardShadow`
- `src/components/experience-v2/offer-mobile-bar.tsx` — widoczność paska (po 600 px, chowa się przy `#zapytanie`), dziś granatowe tło `var(--fa-navy)`
- `src/components/experience-v2/offer-inquiry.tsx` — S14 `#zapytanie`, krok 1 inline (`InquiryInline`)
- `src/components/inquiry-wizard/inquiry-wizard.tsx` — `openAt`, `startFromWidget`, `continueFromInline`, lejek GA4 (`started()` → `form_open` + krok 1)
- `src/components/inquiry-wizard/wizard-steps.tsx`, `wizard-fields.tsx` — wygląd kroków formularza
- `src/components/site/ui.tsx`, `src/components/site/grain.module.css` — kolory (`CREAM`, `LINE`, `MUTED`, `NAVY`, `SAND`…), `buttonClass`, `primaryButtonStyle`; **wspólne klocki nowego stylu — używasz ich, nie piszesz od nowa**
- `docs/design/blog-hubs-2026-11/README.md` — kolory, fonty, grain
- `docs/tasks/FA-1.53.md`, `FA-1.55.md`, `FA-1.60.md` — jak powstały widget, pasek, formularz i lejek

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Na telefonie strona oferty v2 prowadzi do formularza trzy razy pod rząd: CTA „Check availability” pod ceną, zaraz pod nim pełna karta kalkulatora z drugim CTA, a od ~600 px granatowy pasek na dole w starej stylistyce, który otwiera formularz od razu na kroku 2 (`startFromWidget` z domyślnymi wartościami karty przechodzi walidację kroku 1). Po zmianie: w treści jedno CTA, po nim od razu „At a glance”; dolny pasek wygląda jak karta kalkulatora i otwiera formularz na kroku 1, jak każde inne CTA. Desktop bez zmian.

Stan z produkcji (30 XI, 375×812, `/experiences/fly-fishing--southland-south-island-new-zealand`): CTA pod ceną → modal „Step 1 of 3”; pasek → modal „Step 2 of 3 · You as an angler”.

## Decyzje tj (30 XI 2026)
- D1 Na mobile (< `md`) karta kalkulatora znika z treści strony. Desktop: karta w kolumnie bez zmian.
- D2 Zostaje CTA pod ceną (bez zmian) i dolny pasek.
- D3 Pasek w stylu karty kalkulatora (nowe kolory i komponenty), nie granatowy pas.
- D4 Pasek otwiera formularz na **kroku 1**.
- D5 Link WhatsApp z karty przenosi się na mobile do kroku 1 formularza (pod przyciskiem „Next”). Przełącznik waluty na mobile znika (desktop go zachowuje).
- D6 W pasku cena „from …” + drugi wiersz, jeśli mieści się w jednej linii obok przycisku na 360 px; jeśli nie — sama cena.
- D7 Sekcja S14 `#zapytanie` na dole strony zostaje bez zmian w treści (cel kotwicy bez JS).
- D8 W tym zadaniu również formularz (modal + krok 1 inline): **tylko kolory i style komponentów** z `site/ui.tsx` — bez zmian w polach, krokach, tekstach, walidacji i wysyłce.

## Zakres
- [ ] Odczyt stanu: zrzuty 375×812 obecnej strony (góra, pasek, modal z CTA i z paska na którym kroku) + lista miejsc, które wołają `startFromWidget` / `openAt` (w raporcie).
- [ ] **D1:** usunięty mobilny egzemplarz `<OfferWidget {...widget} />` (`mt-6 md:hidden`) z `ExperienceV2.tsx` — warunkowo nie renderowany, nie tylko ukryty CSS-em. Po liście „Inquiry is free…” od razu S3 („At a glance”). Kolumna desktopowa nietknięta.
- [ ] **D4:** CTA w trybie `compact` otwiera formularz przez `wizard.openAt(1)` z odpowiedziami zebranymi do tej pory (jak CTA pod ceną), a nie przez `startFromWidget`. Karta desktopowa nadal używa `startFromWidget` (tam użytkownik wybiera termin/dni/osoby w karcie — zachowanie bez zmian). Dotyczy `fixed` i `custom` („Plan your trip”).
- [ ] **D3/D6:** nowy wygląd paska (`offer-mobile-bar.tsx` + gałąź `compact` w `offer-widget.tsx`): tło i obramowanie jak karta (`CREAM`/`LINE`, `cardShadow` lub cień w górę), zaokrąglone górne rogi, cena krojem i kolorem jak w `PriceHeader`, przycisk `buttonClass` + `primaryButtonStyle` (bez inline'owego `#D9703F`/`#0A2E4D`), `padding-bottom: max(12px, env(safe-area-inset-bottom))`. Drugi wiersz wg D6. Logika widoczności (600 px, chowanie przy `#zapytanie`, `visibility`/`aria-hidden`) zostaje; dodatkowo pasek chowa się, gdy modal formularza jest otwarty.
- [ ] **D5:** `WhatsAppLine` (ten sam komponent/tekst co w karcie) pod przyciskiem kroku 1 w modalu, tylko < `md` i tylko gdy `whatsappUrl` istnieje. `CurrencyPicker` nie pojawia się nigdzie na mobile; kwoty na mobile w walucie strony.
- [ ] **D8:** kroki formularza (`wizard-steps.tsx`, `wizard-fields.tsx`, rama modalu i `InquiryInline`) — karty wyboru, segmenty, liczniki, pola, przyciski „Next/Back”, pasek postępu w kolorach i komponentach z `site/ui.tsx`. Spis zmian w raporcie: element → stary styl → nowy styl.
- [ ] Testy: zaktualizowane `offer-body.test.tsx` / `offer-widget-dates.test.tsx`, jeśli zakładały mobilny egzemplarz karty; nowy test: klik CTA paska → `openAt(1)` (formularz na kroku 1), klik CTA karty desktopowej → zachowanie jak dziś.

## Gotowe, gdy
- [ ] Na 375×812 między listą „Inquiry is free…” a „At a glance” nie ma karty kalkulatora (`data-mode="fixed"` występuje w DOM raz — kolumna desktopowa); na 1440 karta w kolumnie wygląda i działa jak przed zmianą — zrzuty przed/po obu szerokości wklejone.
- [ ] Klik w pasek na mobile otwiera modal z „Step 1 of 3” — na stronie `fixed` i `custom`; red proof: przywrócenie `startFromWidget` w `compact` → test pada (krok 2).
- [ ] Pasek nie ma tła `var(--fa-navy)` ani kolorów wpisanych inline; zrzut na 360 i 390 px, bez ucinania ceny i przycisku.
- [ ] Pasek niewidoczny: przy górze strony, przy otwartym modalu, gdy S14 jest na ekranie — trzy zrzuty / asercje `data-visible`. (Pomiar z 30 XI na prod w emulacji 375×812 pokazał pasek widoczny nad S14 — potwierdzić na prawdziwym telefonie lub w Playwright i naprawić, jeśli to błąd, nie tylko emulacji.)
- [ ] Link WhatsApp widoczny w kroku 1 modalu na mobile (strona z `whatsappUrl`), brak go na desktopie w modalu; przełącznik waluty brak na mobile.
- [ ] Formularz: zrzuty kroku 1–3 (mobile) i kroku 1 inline (S14) przed/po; diff nie zmienia tekstów, nazw pól ani `validateStep`.
- [ ] Lejek: klik paska → `form_open` i krok 1 w GA4 dokładnie raz (dowód z network/console albo test z atrapą `funnel`).
- [ ] Pełne przejście z paska kroki 1→3 i wysłanie na lokalnym środowisku tworzy zapytanie z wybranym terminem, dniami i liczbą osób (wiersz z bazy lokalnej wklejony).
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` zielone — wklejone; lint nie gorzej niż baza.

## Poza zakresem
- Desktop (karta w kolumnie, jej kalendarz `calendarBeside`, przełącznik waluty).
- Treść i układ S14 poza kolorami/komponentami formularza; zmiany pól, kroków, tekstów, walidacji, wysyłki.
- Inne sekcje strony oferty (S3–S13), hero, galeria.
- Strony ofert w starym szablonie (nie v2).
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
brak

## Weryfikacja

    pnpm typecheck && pnpm lint && pnpm test && pnpm build

## Notatki z realizacji

**2026-11-30 — decyzje tj**
- **Kolor ceny w pasku (D3):** „cena krojem i kolorem jak w `PriceHeader`” nie da się wziąć dosłownie — w karcie cena jest biała na ciemnym nagłówku grain, a pasek jest kremowy. Opcje: A — krój Fraunces, granat na kremie; B — mały blok grain za ceną, biały tekst (przy 360 px cena się ucina, chyba że ~17 px). **Wybór tj: A**, drugi wiersz („free inquiry · 24 h”) zostaje.
- **„Desktop bez zmian” a formularz (D8):** modal i S14 to jeden formularz na wszystkich szerokościach, więc nowe kolory widać też na desktopie. Opcje: A — nowy formularz wszędzie; B — nowy tylko na mobile, stary modal na desktopie. **Wybór tj: A** — „desktop bez zmian” dotyczyło tylko karty w kolumnie (ta jest piksel w piksel jak przed: 0 różnych pikseli przy 1440).

**2026-11-30 — pasek nad S14 (pomiar z 30 XI na prod)**
To był prawdziwy błąd, nie artefakt emulacji. Stary `IntersectionObserver` miał `rootMargin: '0px 0px -25% 0px'`, więc S14 liczył się jako „na ekranie” dopiero w górnych 75% ekranu. Gdy górna krawędź S14 była w dolnej ćwiartce, pasek dalej był widoczny i ją zasłaniał. Wynika to z geometrii w kodzie, nie z urządzenia. Pomiar w Playwright przy 375×812, przewijanie co 20 px:
- stary kod (margines przywrócony na chwilę): pasek widoczny przy górze S14 od 792 do 612 px i zasłania do 71 px S14;
- kod z gałęzi (bez marginesu): pasek ukryty przy każdej pozycji.

**2026-11-30 — dodatek**
tj 30 XI: hero exit animation (ScrollAway) removed site-wide in FA-1.99, outside the original scope.
- `ScrollAway` był w trzech plikach: `home/globe-hero.tsx`, `destination-hub/destination-hub-view.tsx`, `site/photo-hero.tsx`. Ten ostatni rysuje hero na `/guides`, `/guides/[id]` i `/for-guides`. Każdy `<section data-block="hero">` jest teraz rozpakowany. `git diff -w` to tylko import i dwa tagi na plik (9 linii). Usunięte: `site/scroll-away.tsx` i jego test (3 testy). `git grep -n "ScrollAway\|scroll-away\|data-scroll-away" -- src` nic nie zwraca. Animacje wejścia (`anim-*`, `fadeSlideUp`) zostały.
- Dowód przy 375 i 1440 na `/`, `/iceland`, `/guides`, `/for-guides`:
  - Scroll 0: wymiary i położenie hero są identyczne przed i po (np. 1440 home `[12,12,1416,876]`).
  - 300 px: przed `matrix3d(…)` i opacity 0,82–0,90; po `none` i 1.
- Piksele przy scroll 0 różnią się tylko renderowaniem tekstu i zdjęcia. Wrapper miał `will-change: transform`, przez co hero było osobną warstwą GPU z tekstem w skali szarości. Teraz tekst ma antyaliasing subpikselowy jak reszta strony. Próba w przeglądarce: z `will-change` przywróconym na hero różnice spadają do maks. 1–2 na kanał (jedno miejsce 5).
- Build: lokalnie nie puszczony, bo serwer dev tj ma działać, a build wymaga zatrzymania stacku (§9). Build zweryfikował job CI `check` na head commicie.
