---
id: FA-7.18
title: Agent mailowy odpowiada na zapytania ze stron /iceland/*; telefon wymagany w ich formularzach
stage: 7
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: fix/fa-7.18-landing-agent-reply-phone
pr: https://github.com/tj0517/Fjordanglers/pull/259
depends_on: [FA-7.13]
blocked_by_questions: []
touches_db: false
touches_prod: true
estimate_h: 4
owner: tj
---

# FA-7.18 — Agent mailowy odpowiada na zapytania bez oferty; telefon wymagany

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu
- `docs/01-architecture.md` §3–4 — statusy i zdarzenia
- `docs/tasks/README.md` — format pliku zadania
- `src/app/api/inquiries/route.ts` — `noOffer`, `skipReason`, blok `after()`
- `src/lib/ai/auto-send.ts`, `src/lib/ai/auto-send-guards.ts` — bramki auto-wysyłki, `NO_OFFER_SKIP_REASON`
- `src/lib/ai/draft-reply.ts`, `src/lib/ai/extract-trip.ts` (`assembleConversation`), `src/lib/ai/knowledge.ts` — z czego powstaje szkic
- `src/lib/inquiries/experience-lookup.ts` — `tripTitleOf`, `TRIP_TITLE_FALLBACK`
- `src/components/landing/sections/plan-form.tsx`, `src/components/landing/sections/suggestion-form.tsx`, `src/components/inquiry-wizard/wizard-state.ts` — trzy formularze

## Cel
Zapytanie ze strony `/iceland/*` nie ma oferty ani przewodnika, więc agent mailowy celowo je
pomija (FA-7.08, decyzja 4) i klient czeka na człowieka. Decyzja tj z 2026-12-16 to odwraca:
agent odpowiada na takie zapytania zwykłą ścieżką, z ogólnej wiedzy o Islandii, a nie z wiedzy
o jednym przewodniku. FA dobiera przewodnika później, po zapytaniu i dostępności. Do tego telefon
staje się wymagany w każdym formularzu tych stron, z etykietą „Phone”.

Stan wyjściowy (odczyt 2026-12-16): `route.ts` bez `trip_id` i `experience_page_id` zapisuje
zdarzenie z `NO_OFFER_SKIP_REASON` i wraca przed `autoSendReply` (3 zapytania z `/iceland/*`,
wszystkie bez szkicu). Wiedza jest: aktywny wpis `destination` dla Islandii + `instructions` +
`tone`; `loadKnowledge` wybiera kraj po `inquiries.trip_country`. Po odblokowaniu szkic mówiłby
„Your trip” zamiast nazwy strony; `selected_option` nie dociera do agenta. Telefon: wymagany w
kreatorze (`inquiry_form`), opcjonalny jako „Phone, for a short call” w `plan_form` i `suggestion`.

## Zakres
- [ ] Bieżący odczyt w raporcie: pliki z Kontekstu na aktualnym `main`; na prod SELECT aktywnych
      wpisów `agent_knowledge` (kind, country, długość) i zapytań z `page_slug like 'iceland/%'`
      (id, daty, statusy — bez danych osobowych). Różnice wobec stanu wyjściowego przed kodem.
- [ ] STOP — czy `feat/fa-s.02-closer-sms-channel` jest w `origin/main`. Dodaje nocną ciszę agenta
      mailowego zaraz po usuwanej linii `if (noOffer) return`. Jeśli zmergowane — cisza ma działać
      dalej, także dla zapytań bez oferty. Jeśli nie — nie czekać: opisać konflikt w raporcie.

Agent:
- [ ] Zapytanie bez oferty idzie tą samą ścieżką co z ofertą: szkic → sędzia → limit dzienny →
      wysyłka albo szkic dla admina. Blok `noOffer` i `NO_OFFER_SKIP_REASON` znikają, razem z
      nieaktualnym opisem w nagłówku `route.ts`.
- [ ] Wszystkie inne blokady zostają: podejrzane zapytanie, powtórka z tego samego maila,
      człowiek przejął wątek, status, limit dzienny, `AI_AUTO_REPLY_ENABLED`.
- [ ] Bez oferty agent i sędzia dostają tytuł strony (`landing_pages.h1` po `page_slug`) i
      `selected_option`, jeśli jest. Tytuł idzie pod istniejącą etykietę strony, z której przyszedł
      klient: to wskazówka, nie wybór klienta. Nigdy „Your trip”.
- [ ] Wiedza: `instructions` + `tone` + `destination` kraju zapytania. Bez wpisu `guide`, dopóki
      zapytanie nie ma przypisanego przewodnika.
- [ ] To samo działa dla ręcznego „Zaproponuj” w panelu i dla późniejszych maili klienta
      (`email-inbound`), bo używają tego samego `draftReply`.
- [ ] Zmiana dotyczy każdej strony landingowej, nie tylko Islandii. Wypisać kraje, których strony
      przyjmują zapytania bez oferty, a nie mają wpisu `destination`, i zapytać tj, co ma robić agent.

Telefon:
- [ ] `plan_form` i `suggestion`: pole wymagane, etykieta „Phone”, bez „for a short call”.
- [ ] Ta sama reguła co w kreatorze (co najmniej 7 cyfr) i ten sam komunikat, z jednego wspólnego
      miejsca, nie kopiowane trzeci raz.
- [ ] Zgoda SMS pod polem (`SmsConsentHint`) bez zmian.

## Gotowe, gdy
- [ ] Testy trasy: zapytanie bez oferty z każdego z 3 typów formularza woła `autoSendReply` i nie
      zapisuje zdarzenia „no offer”. Pokazane na czerwono na kodzie sprzed zmiany.
- [ ] Testy trasy: podejrzane zapytanie i powtórka bez oferty nadal nie wołają `autoSendReply`.
- [ ] Test szkicu: dla zapytania bez oferty wejście modelu ma tytuł strony i `selected_option`, bez
      „Your trip”; `usedEntries` ma wpis Islandii i nie ma wpisu `guide`. Zapytanie z ofertą daje to
      samo wejście co przed zmianą.
- [ ] Próba na prawdziwym modelu, lokalnie, nic nie wysłane: 3 zmyślone zapytania (salmon-day, 2
      wędkarzy, lipiec; multi-day, 4 wędkarzy, sierpień; multi-day, 4 wędkarzy + 1 niewędkujący,
      czerwiec 2028). Pełne szkice i werdykty sędziego w raporcie. Żaden szkic nie podaje
      przewodnika, wody ani ceny, których nie ma we wpisie Islandii.
- [ ] Testy formularzy: `plan_form` i `suggestion` bez telefonu albo z mniej niż 7 cyframi nie
      wysyłają żądania, pokazują błąd i przenoszą fokus na pole. Pokazane na czerwono.
- [ ] `grep -rn "for a short call" src` i `grep -rn "NO_OFFER_SKIP_REASON" src` nic nie zwracają.
- [ ] CI na głowie PR zielone — lista wklejona; `scripts/lane.sh status B` w raporcie.
- [ ] Po deployu (otwarte do tego czasu): jedno testowe zapytanie z `/iceland/multi-day` ma
      `agent.auto_send_decided` z niepustym `draft_message_id` (SELECT + wynik).

## Poza zakresem
- Tekst wpisów `agent_knowledge` (ceny, sezony, zakazy): tj edytuje w panelu. Braki wypisać w raporcie.
- Automatyczny wybór przewodnika, sprawdzanie dostępności.
- Bot SMS (FA-S.01, FA-S.02) i to, kiedy agent mailowy milczy obok niego.
- Wymaganie telefonu w API: `POST /api/inquiries` dalej przyjmuje zapytanie bez numeru.
- Stary formularz oferty v1 (`InquiryWidget`) → znika w FA-7.17.
- Odpowiadanie na zapytania, które już przyszły. Inne pola formularzy, kroki, wygląd; `landing_sections`.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- STOP — próba potrzebuje klucza modelu, którego tor nie ma. Skrypt wymaga tylko
  `ANTHROPIC_API_KEY`, bierze wiedzę z pliku zrobionego read-only SELECT-em (nie commitowany), nie
  ma ścieżki wysyłki i nie drukuje klucza. Agent daje jedną dokładną komendę i czeka. Nie szuka klucza sam.
- STOP — przed merge tj czyta 3 szkice. Od deployu te maile idą do klientów same.
- STOP — przed testowym zapytaniem na prod: tj podaje adres e-mail i decyduje, kto wysyła. Drugi
  STOP przed ustawieniem go na `cancelled` (zwykłą ścieżką statusu, nigdy DELETE).
- Merge do `main` = deploy na produkcję; merguje tj. Bez zmiany schematu, bez migracji.

## Weryfikacja
    pnpm typecheck && pnpm lint && pnpm knip && pnpm test run
    grep -rn "for a short call" src
    grep -rn "NO_OFFER_SKIP_REASON" src
Build potwierdza job CI `check`. Przed PR i po każdym merge innego toru: `git fetch origin && git
merge origin/main`, `supabase db reset`, testy jeszcze raz. UI: zrzuty obu formularzy (błąd pustego
telefonu, wypełnione) na desktopie i mobile przez Playwright MCP do `.playwright-mcp`.

## Notatki z realizacji

- **2026-12-16 — S.02 niezmergowane.** `origin/feat/fa-s.02-closer-sms-channel` nie jest przodkiem `origin/main`. Jego blok nocnej ciszy (`emailAgentNightSilenced`) stoi zaraz po usuniętym tu `if (noOffer) return`. Kto merguje drugi: zostawia blok nocny, usuwa `if (noOffer) return`; cisza obejmuje wtedy też zapytania bez oferty. Wpis w `docs/deferred-tasks.md`.
- **2026-12-16 — zmiana uboczna.** Zapytanie bez oferty i bez strony (ręczne, z maila) nie dostaje już w wejściu modelu linii „Your trip”, tylko brak linii o wyprawie. `tripTitleOf` / „Your trip” zostaje w mailach i panelu bez zmian.
- **2026-12-16 — próba na prawdziwym modelu.** tj uruchomił `scripts/proofs/fa-7.18-trial.mts` (Sonnet `claude-sonnet-4-6`, wiedza z read-only SELECT, md5 zgodne z prod). 3 szkice, sędzia: send=true (0.95 / 0.92 / 0.92). Żaden szkic nie nazywa przewodnika ani wody. Ceny i liczba przewodników z wpisu Iceland. tj przyjął 3 szkice do otwarcia PR.
- **2026-12-16 — luka w wiedzy (tj).** Wpis Iceland nie mówi nic o brown trout w czerwcu–sierpniu ani o sea trout w czerwcu. Szkice 2 i 3 to dopowiedziały, a sędzia przepuścił. Tekst `agent_knowledge`, prompt i sędzia bez zmian w tym PR (poza zakresem).
- **2026-12-16 — build.** `origin/main` (303b9dc3, FA-7.14, 16:49) był już bazą gałęzi, merge niepotrzebny. `pnpm build` lokalnie: przy zatrzymanym stacku fa_b, ze zmiennymi z commitowanego `.env.test` wczytanymi do procesu (jak CI, bez tworzenia `.env.local`), wynik 0. Bez nich build pada na braku klucza Stripe przy `/api/stripe/webhook` (środowisko, nie kod).
- 2026-12-23: zamknięte (tj). Prod: 4 ostatnie zapytania z `/iceland/*` (od 19.12) mają szkic i wysłaną odpowiedź agenta (`agent.auto_send_decided`, `sent=true`).
