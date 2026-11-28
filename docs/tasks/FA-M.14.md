---
id: FA-M.14
title: Panel przewodnika po pierwszym prawdziwym teście — banery (i), logo, bez blokady sezonu, bez ślepego zaułka po podłączeniu kalendarza, link zaproszenia z ekranu bez listingu, logowanie Google schowane
stage: M
status: done
difficulty: M
model: sonnet
model_approved:
effort: medium
agent: fa-web
branch: feat/fa-m.14-guide-panel-fixes
pr: 221
depends_on: []
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h: 4
owner: tj
---

# FA-M.14 — Poprawki panelu przewodnika po pierwszym teście

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `src/app/dashboard/layout.tsx` (NoListingNotice), `src/components/dashboard/sidenav.tsx`
- `src/app/dashboard/trips/page.tsx`, `src/app/dashboard/trips/[id]/page.tsx`,
  `src/app/dashboard/calendar/page.tsx`, `src/app/dashboard/account/page.tsx` (+ `CalendarConnectCard.tsx`, `PushSettings.tsx`)
- `src/components/dashboard/availability-calendar.tsx`, `src/actions/availability.ts` (`setOpenSeason`)
- `src/app/connect-calendar/done/page.tsx`, `src/app/connect-calendar/[token]/ConnectPanel.tsx`,
  `src/app/api/calendar/google/callback/route.ts`
- `src/components/auth/auth-tabs.tsx`, `src/components/auth/google-auth-button.tsx`
- `src/app/invite/[token]/page.tsx`, `src/app/invite/[token]/InviteForm.tsx`, `src/actions/guide-invites.ts`
- `src/lib/analytics/third-party-free-routes.ts`
- `public/brand/dark-logo.png` (logo z `/reset-password`)

## Zakres
1. **Banery informacyjne.** Przy h1 każdej strony panelu przycisk (i); dotknięcie otwiera baner z tekstem
   poniżej, ponowne dotknięcie albo X zamyka. Jeden wspólny komponent, dostępny (button z aria-label
   „About this page”, aria-expanded). Teksty (dosłownie):
   - Requests (`/dashboard/trips`): "New requests from FjordAnglers land here. Open one to see the client's brief,
     then accept, decline or suggest other dates. You'll also get each request on WhatsApp, so you can reply from
     there without logging in."
   - Request detail (`/dashboard/trips/[id]`): "This is the client's brief. Accept, decline or suggest other dates —
     we pass your answer on to the client. An empty day in your calendar isn't a booking: we always ask you first."
   - Calendar (`/dashboard/calendar`): "Tap a day to block it — we won't send you requests for blocked days. Days that
     are busy in your connected Google or Apple calendar are blocked automatically. An empty day isn't a booking: we
     always ask you first."
   - Account (`/dashboard/account`): "Connect your Google or Apple calendar so we can see when you're busy — we only
     read busy/free times, never event details, and you can disconnect anytime. Turn on notifications to get new
     requests instantly. On iPhone, add the app to your home screen first (Share → Add to Home Screen), then open it
     from the icon."
2. **Blokada sezonu znika z UI.** Usunąć baner/kontrolki „Open season” z `availability-calendar.tsx`. Istniejące
   zablokowane dni i ręczne blokowanie dni zostają. `setOpenSeason` usunąć tylko, jeśli nic innego go nie używa
   (knip). Bez zmian w bazie, żadne dane nie są usuwane.
3. **Bez ślepego zaułka po podłączeniu kalendarza z linku (bez sesji).**
   - `/connect-calendar/done` (Google z podpisanego linku): główny przycisk „Open FjordAnglers app” →
     `/login?next=/dashboard/calendar` i linijka „You can also close this page.” Teksty statusów zostają.
   - Stan sukcesu `ConnectPanel` (Apple z podpisanego linku): ten sam przycisk i linijka.
   - Powrót Google z sesją (`/dashboard/calendar?google=…`) zostaje bez zmian.
4. **Ekran bez listingu → podpięcie konta.** W `NoListingNotice` pole „Paste your invite link” + przycisk
   „Link my account”. Przyjmuje pełny URL zaproszenia albo sam kod; wyciąga token i przechodzi na
   `/invite/<token>`, który już obsługuje zalogowanego użytkownika. „Log out” zostaje. Bez nowej akcji serwera,
   bez zmian w bazie. Na stronie zaproszenia jeden ogólny błąd dla zalogowanego użytkownika zastąpić komunikatem
   per powód odmowy, który funkcja redeem już zwraca (`email_mismatch` → "This invite was sent to a different email
   address. Log out and sign in with that address, or ask us for a new link."; `account_already_linked` → "This
   account is already linked to a guide profile."; `expired`/`used`/`revoked`/`not_found` → zostaje "This invite
   link is no longer valid — ask FjordAnglers for a new one."; `account_is_admin` → "Admin accounts can't be linked
   to a guide profile."; `guide_already_linked` → "This guide profile is already linked to another account — get in
   touch with us."). Dla niezalogowanego odwiedzającego nic się nie zmienia.
5. **Schować „Sign in / Sign up with Google”.** Oba użycia `GoogleAuthButton` w `auth-tabs.tsx` za jedną nazwaną
   stałą (domyślnie false, komentarz: schowane przez tj 2026-11-27, logowanie Google nie działa). Nie usuwać
   komponentu ani providera. Podłączanie **kalendarza** Google to inny przepływ i musi dalej działać.
6. **Logo zamiast tekstowego znaku.** Trzy znaki „Fjord<span>Anglers</span>” w `sidenav.tsx` zastąpić
   `public/brand/dark-logo.png` przez next/image (alt „FjordAnglers”, link do `/dashboard/trips`), i to samo logo
   na górze `/connect-calendar/done`, `ConnectPanel`, `/r/[token]` i ekranu bez listingu. Ikony PWA już pokazują
   znak FA — zostają.

## Gotowe, gdy
- [ ] Każda z 4 stron pokazuje przycisk (i); dotknięcie otwiera dokładny tekst, dotknięcie/X zamyka — test komponentu + zrzuty.
- [ ] Brak kontrolki „Open season” w kalendarzu; ręczne blokowanie dnia działa — test + zrzut.
- [ ] `/connect-calendar/done?status=connected` i stan sukcesu ConnectPanel pokazują „Open FjordAnglers app”
      z linkiem do `/login?next=/dashboard/calendar` — testy (red proof: padają na obecnym main).
- [ ] Ekran bez listingu: wklejenie pełnego URL zaproszenia i samego kodu przechodzi na `/invite/<token>` — test;
      strona zaproszenia pokazuje komunikat per powód dla `email_mismatch` i `account_already_linked` dla
      zalogowanego — testy (red proof: padają na obecnym main).
- [ ] /login i zakładka rejestracji bez przycisku Google — test; „Connect with Google” kalendarza w Account dalej się renderuje — test.
- [ ] Sidenav pokazuje obraz logo, bez tekstowego znaku — test + zrzut (desktop i mobile).
- [ ] Żaden skrypt zewnętrzny nie dochodzi na trasy z THIRD_PARTY_FREE_ROUTES (istniejący test dalej zielony).
- [ ] Pełny suite, tsc, eslint, knip zielone; CI zielone. Zrzuty w `.playwright-mcp/FA-M.14/`.

## Poza zakresem
- Jakakolwiek zmiana w bazie, nowe tabele albo akcje serwera poza nawigacją po stronie klienta z linku zaproszenia.
- Naprawa samego logowania Google; powiadomienia push; FA-M.11 (klucze VAPID).
- Przeprojektowanie panelu poza punktami wyżej.
Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Decyzje tj (2026-11-27)
(i) przy nagłówku z banerem po dotknięciu; blokada sezonu znika z UI; po podłączeniu z linku potwierdzenie
z „Open FjordAnglers app” do logowania; logo zamiast znaku tekstowego; logowanie Google schowane, podłączanie
kalendarza Google zostaje; ekran bez listingu dostaje opcję linku zaproszenia.

## Bramki STOP
- Jakakolwiek zmiana w bazie albo migracja → stop (nie przewidziana; touches_db false).
- Jakakolwiek zmiana providerów albo ustawień Supabase Auth → stop, robi tj.
- Lokalny spacer z `RESEND_DEV_FAKE=1`; nigdy nie czytać `.env*`.
- Stan bazy tylko z bieżącego odczytu, nigdy z pamięci, notatek ani pliku typów.

## Weryfikacja
```
pnpm test -- --run
pnpm exec tsc --noEmit && pnpm lint src && pnpm knip
grep -rn "Fjord<span" src/components/dashboard src/app/connect-calendar src/app/r
grep -rn "setOpenSeason\|Open season" src
```

## Notatki z realizacji
- **2026-11-28, tj (wf-review):** accepted PR #221 at b7a9ac0 — CI green (check, db, knip, secrets; run 46145277058); Vercel Preview red = known missing Supabase key on preview builds (FA-1.74/1.91/1.95), not required. Reviewed diff: PageInfo (i) on 4 pages with tj's texts verbatim; Open season UI and setOpenSeason removed (authorization guard test moved to setAvailability — accepted); "Open FjordAnglers app" → /login?next=/dashboard/calendar on all done statuses + Apple success; per-reason invite messages only for signed-in claim, dead links keep the generic line; email_mismatch → Log out with next limited to /invite/<43-char code> (no open redirect); invite-link paste uses a full page load; GOOGLE_SIGN_IN_ENABLED=false, calendar Google connect unaffected; logo replaces the wordmark. Agent's four in-scope choices accepted. Deferred: hide "Link this account" after email_mismatch, doubled drawer logo, panel naming (Assignments / My Trips / Requests).
