---
id: FA-A.18
title: Strona instrukcji bota
stage: A
status: done
difficulty: M
model: sonnet
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.18-bot-instructions
depends_on: [FA-A.04]
blocked_by_questions: []
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
pr: 320, 322
---

# FA-A.18 — Strona instrukcji bota

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md` — reguły i konwencje
- `docs/02-data-model.md`, sekcja `agent_knowledge` — rodzaje wpisów, ograniczenia
- `docs/05-agent-operations.md` §3, §5, §9 — bramki STOP, format raportu, lokalny stack
- `packages/core/src/ai/knowledge.ts`, `draft-reply.ts`, `draft-reply-prompt.ts` — jak bot ładuje teksty, buduje prompt, zapisuje draft
- `packages/core/src/messages/card-reply.ts`, `apps/web/src/app/api/inquiry-reply/route.ts`, `apps/admin/src/actions/reply.ts` — jak panel prosi o draft przez serwis
- `apps/web/src/lib/provider-fake.ts` — lokalny stand-in AI
- `supabase/migrations/20261005000000_add_agent_knowledge.sql` — tabela, RLS, granty
- `supabase/migrations/20261220120000_fa_7_19_email_templates.sql` §2–3 — precedens: tekst edytowany w panelu, stemplowany i auditowany przez bazę
- `packages/db/src/email-templates.ts`, `apps/admin/src/actions/emails.ts`, `apps/admin/src/tests/emails-access.test.tsx`
- `apps/admin/src/app/(panel)/bot-settings/page.tsx` — gdzie strona trafia
- `apps/web/src/actions/knowledge.ts` — stary panel edytuje te same wiersze i zostaje
- `packages/core/src/inquiries/list.ts` — jak liście inquiries
- `packages/db/src/auth/staff-role.test.ts` — asertuje, że `staff` nic nie czyta z `agent_knowledge` bezpośrednio; musi zostać zielony

## Cel
Krzychu i tj edytują dwa teksty bota — Instrukcje i Ton — w nowym panelu, i mogą przetestować zmianę na realnym inquiry przed zapisem. Bot czyta te same wiersze już dziś, więc zapis działa od następnego draftu.

## Jak to ma wyglądać

```
Bot settings › Instructions        Last change: Krzychu, 18 Dec
( Instructions )  ( Tone )
+------------------------------------------+
| the whole text, editable                 |
+------------------------------------------+
Try it on an inquiry
( Anna K. · Iceland · 21 Dec  v )   ( Try )
+------------------------------------------+
| the draft written with the text above    |
+------------------------------------------+
( Save )        Change history v
                18 Dec, Krzychu   ( View ) ( Restore )
```

- Dostęp: właściciel i staff (Krzychu), z "Bot settings".
- Przebieg: Krzychu edytuje tekst, wybiera inquiry, klika Try, czeka kilkanaście sekund i czyta e-mail, który bot napisałby z tekstem teraz w polu. Edytuje i próbuje ponownie albo klika Save.
- Try pokazuje tylko nowy draft, nie porównanie ze starym.
- Try jest opcjonalne: Save działa bez niego, bez dodatkowego pytania.
- Lista inquiries na Try zawiera 20 najnowszych. Try zawsze jest e-mailem do klienta.
- Try nigdy nie jest wysłany ani zapisany w inquiry; znika po przeładowaniu strony.
- Zakładka Tone ma ten sam try-out.
- Restore działa od razu, bez Try, i sam jest nową zmianą w historii (nic nie ginie).
- Historia startuje z wdrożeniem i obejmuje zmiany ze starego panelu.
- Dwie osoby edytują jednocześnie: druga dostaje ostrzeżenie zamiast nadpisania pierwszej.
- Niezapisane zmiany: przełączenie zakładki i Restore obie pytają „wyrzucić niezapisane zmiany?" (tj, 2026-12-23). Zakładki są też zablokowane podczas trwającego zapisu, try lub restore.
- Stany: pustego tekstu nie można zapisać; przy każdym błędzie (zapis lub try) pojawia się komunikat.
- Strona informuje, że część reguł jest zaszyta w kodzie i ten tekst ich nie zmienia.
- Poza zakresem: wiedza o krajach i przewodnikach, wyłączanie instrukcji. Zostają w starym panelu.

## Zakres

- [x] Odczyt aktualnego stanu: pliki powyżej na branchu; prod zapytaniem — ostatnia migracja, triggery na `agent_knowledge`, liczba aktywnych wpisów per kind.
- [x] Aktualizacja pliku zadania w pierwszym commicie: sekcja jak wyżej, `difficulty: M`, `effort: high`, `blocked_by_questions: []`, zakres i kryteria.
  W `docs/04-open-questions.md`: O-64 resolved (tj, 2026-12-23), przy O-22 notka. Aktualizacja wiersza INDEX.
- [x] Migracja, w osobnym db PR: baza sama zapisuje każdą zmianę tekstu wpisu `instructions` lub `tone` z obu paneli, z tekstem przed, tekstem po, osobą i datą. Preferowane: audit trigger piszący do `audit_log`. Wersja sprzed pierwszej zmiany musi być przywracalna. Osoba z `updated_by`. RLS i granty na `agent_knowledge` bez zmian. Regeneracja `database.types.ts` gdy się zmienia.
- [x] STOP — przed merge db PR: PR z zielonym CI, opis co się dzieje i czy można cofnąć.
- [x] Warstwa danych w `@fa/db` / `@fa/core`: odczyt aktywnego wpisu per kind, zapis z opt. lockiem, lista historii per kind, przywracanie wersji.
- [x] Gdy kind nie ma dokładnie jednego aktywnego wpisu — zakładka pokazuje komunikat o sortowaniu w starym panelu.
- [x] Try-out: podział `draftReply()` tak, że budowanie + pytanie modelu jest osobne od zapisu draftu. Try-out używa tej pierwszej części z niezapisanym tekstem w miejsce zapisanego. Reszta promptu (drugi tekst, wiedza o krajach i przewodnikach) pochodzi z bazy. Wszystko inne w prompcie identyczne z "Generate draft". Działa przez serwis za panelowym sekretem i sprawdzeniem team-member, jak `/api/inquiry-reply`.
- [x] Strona i jej server actions, każda action wywołuje `requireStaff()` jako pierwsze; link na "Bot settings".
- [x] STOP — live preview, przed prośbą o review.

## Gotowe, gdy

- [x] Test: zapis przez konto `staff` zmienia tekst w prompcie, który buduje draft-builder (asercja na prompcie przekazanym do stand-inu `complete`, nie tylko na wierszu).
- [x] Test: przywrócenie wcześniejszej wersji zapisuje dokładnie ten tekst i dodaje wiersz historii z przywracającą osobą. Obejmuje przywrócenie wersji sprzed pierwszej zmiany.
- [x] Test: try wstawia niezapisany tekst do promptu, a wiersz `agent_knowledge`, wiersze `messages` (w tym istniejący draft) i `inquiry_events` zostają bez zmian. Raz dla Instructions, raz dla Tone.
- [x] Red proof: przy celowo zostawionym zapisie draftu na ścieżce try — test nie przechodzi. Wklejony failure.
- [x] Red proof: `angler` i niezalogowany są odmówieni przez każdą nową action, a site route odmawia wywołania bez panelowego sekretu i z osobą spoza teamu.
- [x] Red proof: zapis bazujący na nieaktualnej wersji jest odmówiony z ostrzeżeniem, tekst drugiej osoby pozostaje.
- [x] Red proof: przy celowo usuniętym lokalnie triggerze migracji — test historii nie przechodzi. Zmiana przez action starego panelu pojawia się w historii z właściwą osobą.
- [x] Istniejące testy dla `draftReply`, `auto-send`, `card-reply` i `staff-role` przechodzą bez osłabionych asercji.
- [x] `pnpm turbo run typecheck lint test build` zielone, CI PR-ów (`check`, `knip`, `db`, `secrets`) zielone.

## Poza zakresem
- Wiedza o krajach i przewodnikach, fakty z potwierdzonych danych → FA-A.19.
- Reguły w `CLIENT_DRAFTING_RULES`, model, automatyczne odpowiedzi, sędzia.
- Treść produkcyjnych tekstów: nigdy nie pisać do nich.
- Usuwanie/zmiana `/admin/knowledge` w starym panelu.
- Tworzenie konta Krzycha na produkcji (prod nie ma dziś konta `staff`; zgłoszone w raporcie).
- Cokolwiek dla przyszłego przebudowania AI.

## Bramki STOP
- Przed merge db PR: PR z zielonym CI, opis.
- Przed prośbą o review: live preview.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm --filter @fa/admin test:e2e
git diff origin/main...HEAD | grep -nE '^\+.*(as any|eslint-disable)'
git diff origin/main...HEAD -- apps/admin/src apps/web/src/app | grep -nE '^\+.*\.from\('
```

E2E w `apps/admin/e2e`: edit → Try → Save → View → Restore, z `PROVIDERS_DEV_FAKE`.

## Decyzje techniczne
- 2026-12-23: Audit trigger AFTER UPDATE na `agent_knowledge`, pisze do `audit_log` tylko dla kind IN ('instructions','tone') gdy body się zmienia. Wzorzec identyczny z `email_templates_audit`. Odrzucono: osobną tabelę `agent_knowledge_history` — `audit_log` jest już infrastrukturą na to.
- 2026-12-23: Optymistyczny lock przez przekazanie `updated_at` z momentu ładowania wpisu i sprawdzenie w UPDATE WHERE id = $id AND updated_at = $expected. Odrzucono: wersję licznikową — `updated_at` jest już polem.
- 2026-12-23: Try-out przez nową route `/api/bot-instructions-try` na serwisie (obok `/api/inquiry-reply`), nie nowy `step` w istniejącej route. Odrzucono: rozszerzenie istniejącej route — ta route jest dla card-reply, miesza odpowiedzialności.
- 2026-12-23: Wyekstrahowana funkcja `buildDraftContent(params, overrides?)` z `draft-reply.ts`; `draftReply` = `buildDraftContent` + zapis. Try-out używa tylko `buildDraftContent`. Odrzucono: osobny plik — split wewnątrz pliku jest czytelniejszy.
- 2026-12-23: `listRecentInquiriesForTry()` w `packages/db/src/agent-knowledge.ts` — małe zapytanie; niepotrzebna osobna funkcja w core. Odrzucono: pełen `listInquiries` z core — za ciężki.

## Notatki z realizacji
- 2026-12-23, round 3: Niezapisane zmiany — decyzja tj: `askDiscard(dirty)` przy przełączeniu zakładki i przy Restore. Zakładki zablokowane (`switching || saving || trying || restoring`) żeby późna odpowiedź jednej operacji nie nadpisała stanu innej.
- 2026-12-23, round 1: dodano `useUnsavedGuard` (hook `beforeunload`) i `askDiscard` (window.confirm). Ochrona działa też przy przełączeniu zakładki i przy Restore — oba używają `askDiscard(dirty)`.
- 2026-12-16, tj: jedna strona z instrukcjami bota, Krzychu ma do niej dostęp.
- 2026-12-23, tj (odpowiedzi na pytania z prompta FA-A.18):
  O-64 resolved: Krzychu sam edytuje tekst i może go przetestować na inquiry przed zapisem.
  Wdrażamy pomimo planowanego przebudowania całego AI — strona ma być mała, bez abstrakcji na przyszłość.
  Historia: trigger audit_log; wersja sprzed pierwszej zmiany przywracalna przez old_data pierwszego wiersza historii.
  Try: zawsze e-mail do klienta, nigdy nie zapisany, lista 20 najnowszych inquiries.
  Dwa PR: migracja osobno (db PR), kod po merge db PR.
- 2026-12-23, odbiór tj: PR #320 i #322; migracja 20261223170000 na produkcji sprawdzona odczytem, CI zielone na d29fe048, strona przyjęta na żywym podglądzie bez zmian.
