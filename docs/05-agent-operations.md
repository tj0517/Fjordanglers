# Agent operations

How AI agents (Claude Code and Cowork) work in this repo. This is the contract between
the founders and the agents. Read it once per session.

## 1. The loop

```
docs/tasks/FA-x.yy.md ──▶ wf-task (Claude app, repo agent-workflow) builds a self-contained prompt
        │
        ▼
agent works on branch ──▶ report (format §5) ──▶ PR
        │
        ▼
wf-review (Claude app) ──▶ coverage table: proven / declared / uncovered
        │
        ▼
founder merges ──▶ task status → done in the task file + INDEX.md
```

Since 2026-09-22 prompts and reviews come from the shared `wf-*` skills (tj's
`agent-workflow` repo, project context `projects/fa/project.md`), the same for every
project. The prompt carries branch and status housekeeping itself — the agent does **not**
run `/fa-task`. `/fa-task`, `/fa-review` and `.claude/agents/fa-reviewer.md` stay in the
repo: the reviewer checklist (§5 of that file) is still read by every review.

One task = one branch = one PR. The agent never starts a second task in the same
session without being told to. The agent never pushes to `main` directly and never
merges a PR — merges are done by the founder (tj). Tasks are files in `docs/tasks/`; there is no other
backlog. Notion holds the business plan, not the engineering tasks.

**Sync rule** — nieaktualne od 27 IX 2026: `stage-1` zamknięty, jedyną bazą jest `main`
(job `sync` w CI dotyczy tylko PR-ów do `stage-1`). Do 27 IX: po każdym merge stage-1 → main
natychmiast PR zwrotny main → stage-1.

**Bramka martwego kodu i lintu:** `pnpm knip` i `pnpm lint` blokują PR od FA-1.08 —
oba kroki w `ci.yml` straciły `continue-on-error`, bo oba zeszły do zera. Nowy
nieużywany eksport, nowy błąd lintu i nieużywana dyrektywa `eslint-disable`
(skrypt `lint` ma `--report-unused-disable-directives`) czerwienią CI.

## 2. Models and effort

Default model is set in `.claude/settings.json`. Subagents override in their frontmatter.
Task files carry a `difficulty` and the recommended model; **the human decides per task**
whether to spend the bigger model, based on weekly usage.

| Difficulty | Typical task | Model | Effort | Approval |
|---|---|---|---|---|
| S | one file, one rule, no schema | Sonnet | low–medium | none |
| M | a feature slice, a migration with no data move | Sonnet | medium–high | none |
| L | cross-cutting refactor, migration with backfill, state machine | Opus | high | none (default for L) |
| XL | stage-4 schema refactor, monorepo extraction, anything touching production data irreversibly | Opus by default; **Fable only if tj approves for this task** | max | required — recorded in the task file as `model_approved: fable by tj <date>` |

Planning (`fa-architect`) and review (`fa-reviewer`) run on Opus regardless of the task's
implementation model; a wrong plan or a missed regression costs more than the tokens.
`fa-task` (Cowork) asks for consent before recommending Opus-max or Fable and says why.

## 3. STOP gates

The agent halts and asks before any of these, even if the task seems to imply it:

- any write to the production database (`uwxrstbplaoxfghrchcy`) — `execute_sql` with
  anything but SELECT, `apply_migration`, and `db push` from any terminal. Since FA-1.20
  migrations reach prod **only** through `.github/workflows/deploy-db.yml` (job
  `migrate-prod`, `workflow_dispatch`, approved by tj in Environment `production-db`);
  the agent never dispatches that job and never holds a database URL
- the order of a migration and the code that needs it. Merge to `main` deploys the code
  to prod at once, while the migration reaches prod only after the `migrate-prod`
  dispatch and tj's approval. So either the merged code must not require the new
  column/table before that push, or the migration goes first in its own migration-only
  PR, merged and pushed before the code PR. Which of the two is tj's call per task
  (FA-1.63: migration first)
- `migration repair`, editing or deleting an existing migration file, rewriting history
- dropping a table or column, deleting rows, deleting files
- changing secrets, tokens, env vars in Vercel, Supabase Auth settings, Stripe webhooks
- changing a function or enum referenced by an RLS policy (show the diff against the
  baseline first)
- anything listed under "Out of scope" in the task that turns out to block progress

A STOP is a message that names the action, the reason and the exact command, then waits.
`scripts/agent-guard.sh` (PreToolUse hook) additionally blocks the most dangerous shell
patterns unless `FA_ALLOW_PROD=1` is set for that command.

## 4. Reading before writing

The first checklist item of every task is "read the current state of X". For the
database that means a query now, not the types file, not the migration folder, not memory.
For code it means opening the file, not recalling it. A report that says "the table has
columns A, B, C" without a query output is a *declared* claim, not a *proven* one, and
`fa-review` will mark it so.

## 5. Report format

Every task ends with this, pasted into the PR description:

```
## Report — FA-x.yy <task name>

### Done
- <item> — evidence: <command + output excerpt / query result / test name>

### Not done
- <item> — why

### Noticed, not touched (→ docs/deferred-tasks.md)
- <thing> — where — why it matters

### Needs a decision
- <question> — options — my recommendation

### Verification
<paste of the verification commands and their output, including the red case for any new guard>
```

"Done" without evidence is "declared". The reviewer's whole job is telling those apart.

### Uczciwość zapisu

Dokumentacja zapisuje tylko to, co się wydarzyło. Nie wpisuj zgody, której nie dostałeś
w tej rozmowie — otwarty STOP zapisuj jako otwarty. Nie przypisuj narzędziu weryfikacji,
której nie wykonuje (`db diff` porównuje bazę z migracjami, nie z plikiem typów; zielone CI
nie dowodzi, że funkcja działa; wiersz wstawiony psql-em nie dowodzi zachowania aplikacji).
Jeśli dowodu nie ma — napisz „niezweryfikowane", nie uzasadnienie.

Obie pomyłki brzmią wiarygodnie i obie przechodzą przez review, jeśli nikt nie sprawdzi
źródła — dlatego są tu wymienione osobno, a nie jako przypis do „Done vs declared".

## 6. Scope discipline

Things noticed on the way — a bug next door, a dead file, a nicer abstraction — go to
`docs/deferred-tasks.md` with file path and one line of why, and nowhere else. Fixing
them in the current PR is the single most common way an agent PR becomes unreviewable.

Exception: if the noticed thing makes the task's acceptance criteria unachievable, stop
and say so; do not silently widen the scope.

## 7. Secrets

The agent never prints an env value, key or token, even to "check it is set" — check
with `test -n "$VAR"`. Service-role keys do not belong in local env files (O-11). If a
tool output contains a secret, the agent does not repeat it in the report.

### MCP servers (`.mcp.json`, committed — no secrets inside)

The agent's MCP servers are pinned to this repo in `.mcp.json` (generated from tj's
`agent-workflow/projects/fa/project.md`). Values live only in your shell (`~/.zshrc`):

- `GITHUB_TOKEN` — fine-grained PAT, this repo only (server `github`)
- `STRIPE_RESTRICTED_KEY` — Stripe **restricted key, Read only** (server `stripe`); never `sk_live`
- Supabase (`supabase-prod`, read-only) uses OAuth: in Claude Code run `/mcp` → Authenticate once.

Check: `bash ~/Documents/agent-workflow/bin/mcp-doctor.sh fa`.

## 8. Subagents

| Agent | Use when | Model |
|---|---|---|
| `fa-architect` | a task needs a plan before code: sequencing, file list, risks, split into sub-tasks | Opus |
| `fa-db` | migrations, RLS, backfills, types regeneration, `db diff` | Sonnet (Opus for L/XL) |
| `fa-core` | repositories, use-cases, guards, state machine, events, metrics catalogue | Sonnet (Opus for L/XL) |
| `fa-admin` | admin screens, views → UI, charts, weekly review | Sonnet |
| `fa-web` | public site, guide portal, token pages, webhooks' HTTP layer | Sonnet |
| `fa-reviewer` | after a task: acceptance-criteria coverage, red proofs, DB claims by query | Opus |

Subagents are invoked by the slash commands or explicitly; each one's file says what it
must read first and what it must never do.

**Exception — inventory + execution in one session.** When a task has a Phase A
(inventory / classification, ending in a STOP) and a Phase B (executing the accepted
list) and both run in the same session, the agent that built the classification also
implements it. Handing a per-file classification table to a subagent costs more context
than it saves and loses the evidence gathered in Phase A. `fa-core` / `fa-web` / `fa-admin`
are for tasks that start from a written spec, not from a table the agent just produced.
(Rule since FA-1.06, 2026-09-05.)

## 9. Lokalne środowisko (8 GB RAM)

Maszyna tj ma 8 GB RAM, a OrbStack dostaje z tego 4 GB (`memory_mib: 4096`, limit działa —
`docker info` pokazuje 3,89 GiB). Cztery, nie trzy, bo na tej maszynie stoją **dwa** stacki
Supabase — FjordAnglers i drugi projekt — a trzy gigabajty na oba oznaczały wypychanie
kontenerów na swap. Skutek uboczny: macOS i wszystko poza Dockerem dzielą pozostałe ~4 GB,
więc reguła „build tylko przy zatrzymanym stacku FA" **zostaje bez zmian** — podniesienie
limitu VM zabrało pamięć hostowi, a to host wykonuje build. Build Next.js i pełny stack
Supabase nadal nie mieszczą się w tym budżecie równocześnie: OrbStack padł z tego powodu
dwa razy w dwa dni (16–17 IX). Poniższe reguły są warunkiem, nie sugestią.

**Stack startuje wyłącznie odchudzony.**

```
supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,realtime,storage-api,postgres-meta
```

Pełnego `supabase start` nie używamy. Zostają **cztery** kontenery (`db`, `kong`, `rest`,
`auth`) zamiast jedenastu. Jeśli któraś z wyłączonych usług okaże się potrzebna — błąd przy
starcie albo w teście — usuń ją z listy **tutaj**, w tym pliku, i w raporcie napisz dlaczego.
Lista ma jedno miejsce prawdy.

**Zadanie dotykające zdjęć albo Storage startuje stack bez `storage-api` na liście `-x`.**
Dziś żaden test z `pnpm test run` nie wychodzi do Storage (`authorization.test.ts` importuje
`guide-photos` / `offer-photos` / `review-media`, ale mockuje `@fa/db/server`
i sprawdza wyłącznie odmowę autoryzacji), więc domyślnie `storage-api` jest wyłączony —
to najcięższy kontener w stacku (235 MiB). `postgres-meta` CLI podnosi sam na chwilę,
kiedy potrzebuje go `gen types --local`.

**`pnpm build` lokalnie tylko przy zatrzymanym stacku.**

```
supabase stop  →  pnpm build  →  supabase start -x …
```

Domyślnie build weryfikuje CI (job `check`); w raporcie wystarczy link do zielonego runu
zamiast lokalnego outputu buildu. Uwaga na dwie rzeczy, które łatwo pomylić: `--max-old-space-size=2048`
siedzi w skrypcie **`dev`**, nie w `build` — `next build` nie ma żadnego pułapu sterty,
więc rośnie, dopóki system pozwala. Zmierzony szczyt RSS procesu głównego przy
zatrzymanym stacku: 1,44 GiB (plus workery generujące strony statyczne, które `time -l`
liczy osobno).

**Przed każdą komendą na stacku sprawdź, czy Docker żyje.**

```
perl -e 'alarm 10; exec @ARGV' -- docker ps --format '{{.Names}}' | head -3
```

Na tej maszynie **nie ma `timeout` ani `gtimeout`** (brak coreutils), więc `timeout 10 docker ps`
nie zadziała — stąd wariant z perlem, który jest wszędzie na macOS. Pusty wynik albo
zawieszenie = OrbStack leży → `orb restart`, odczekaj, ponów **raz**. Drugi raz nie działa
→ STOP, zgłoś tj. Nie diagnozuj kodu, dopóki środowisko nie żyje.

**Test integracyjny z `fetch failed` albo timeoutem na `127.0.0.1:54421` to najpierw
problem środowiska**, a dopiero potem błąd kodu. Kolejność: sprawdź Dockera (wyżej),
potem `supabase status`, dopiero potem czytaj test. 17 IX `inquiryStatusDefault.test.ts`
przekroczył 5 s i wyglądał jak regresja — w rzeczywistości wisiał sam `docker ps`.

**Nie uruchamiaj równolegle dwóch rzeczy ciężkich pamięciowo** — build, Playwright, drugi
stack Supabase. Drugi stack to nie teoria: 17 IX obok FjordAnglers chodził komplet
jedenastu kontenerów innego projektu, razem 22 kontenery w jednym VM.

**`supabase stop` musi zostać sprawdzony, nie uwierzony.** Do 17 IX kontenery lokalnego
stacku nosiły etykietę projektu wziętą ze **starego** źródła — `supabase/.temp/project-ref`,
tak jak robiło starsze CLI — a nie z `project_id` w `config.toml`. CLI 2.75 szuka po
`project_id`, więc `supabase stop` nie znajdywał niczego, wypisywał „Stopped supabase local
development setup." i **zostawiał cały stack działający**. To jest najbardziej prawdopodobna
przyczyna obu awarii OrbStacka: build startował przy stacku, o którym wszyscy myśleli, że
jest zatrzymany.

Naprawione **przez przestawienie kontenerów**, nie przez zmianę `project_id`: stack
zatrzymany i wystartowany od nowa, więc CLI utworzyło go pod nazwą z `config.toml`
(`supabase_db_fjordanglers` itd.). `project_id` zostaje `fjordanglers` — ref produkcji nie
jest nazwą niczego lokalnego (decyzja tj, 17 IX). Od tej zmiany `stop`, `start`,
`db diff --local` i `gen types --local` działają bez żadnego obejścia. Mimo to po
`supabase stop` warto rzucić okiem:

```
docker ps --filter label=com.supabase.cli.project=fjordanglers -q | wc -l    # ma być 0
```

Uwaga przy takich sprawdzeniach: `grep` w powłoce agenta bywa funkcją opakowującą
narzędzie, które **pomija pliki ignorowane przez git**, więc „brak trafień" potrafi być
fałszywy. Do audytu używaj `/usr/bin/grep`.

### PC/WSL2 — tory

Wszystko powyżej dotyczy Maca 8 GB. PC tj to WSL2: 16 rdzeni, WSL widzi 47 GiB RAM, dysk WSL
1 TB, Windows `C:` pod `/mnt/c` (odczyt 15 XII 2026). Obok FjordAnglers chodzą tu stacki innych
projektów — DCS (`scl_a`…`scl_d`, porty 553xx–583xx), Seaclouds (55321), HA — i ich `next dev`.
**Nie ruszamy ich kontenerów ani portów.** Nigdy `supabase stop --all`; `docker stop` tylko na
kontenerze własnego toru.

**Agent pracuje w torze**, nie w głównym checkoucie: własny worktree, własny stack Supabase
(`project_id` `fa_<tor>`), własne porty, własny env. Tabela torów (A–D) jest w
`docs/tasks/_cms-tory.md`; `T` (624xx, `next dev` 3450) to tor próbny.

```
scripts/lane.sh up     <A|B|C|D|T> <gałąź>   # tor od zera albo ponownie: nowa gałąź z origin/main + db reset
scripts/lane.sh status <tor>                 # katalog, gałąź, porty, kontenery — do wklejenia w raport
scripts/lane.sh down   <tor>                 # zatrzymuje tylko stack tego toru, worktree zostaje
cd ~/fa-lane-<tor>/apps/web && pnpm dev -p <port next dev toru>
```

Skrypt można odpalić z głównego checkoutu albo z dowolnego worktree — ścieżkę repo bierze z gita.
Agent, który zaczął w głównym checkoucie, po `up` przechodzi do `~/fa-lane-<tor>` i pracuje tylko tam.

`up` robi: worktree z `origin/main` na nowej gałęzi, `pnpm install` (prawdziwe `node_modules`,
Turbopack odrzuca symlink), podmianę `project_id`, portów 544xx → `<prefiks toru>xx`,
`inspector_port` i adresów `:3000` w `supabase/config.toml`, odchudzony `supabase start` **ze**
`storage-api`:

```
supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,realtime,postgres-meta
```

potem `supabase db reset` (migracje + `seed.sql`) i plik env toru. `config.toml` jest śledzony,
więc podmiana żyje tylko lokalnie: plik dostaje `git update-index --skip-worktree` i nie pokazuje
się w `git status`, więc nie wjedzie w commit. Przy ponownym `up` skrypt przywraca wersję z gita,
przechodzi na nową gałąź i podmienia porty od nowa — zmiana `config.toml` na `origin/main`
(FA-7.11) trafia do toru razem z portami toru.

**Odmowy** (komunikat + kod 1, zanim cokolwiek się zmieni): Docker nie odpowiada w 10 s; mniej niż
20 GB wolnego na `/` albo na `/mnt/c` (pełny `C:` dał cztery restarty WSL w październiku; próg
zmienia `LANE_MIN_FREE_GB`); powłoka eksportuje `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_DB_URL` na
host inny niż `127.0.0.1` / `localhost` (zmienna procesu wygrywa z plikiem env w `next dev`);
gałąź już istnieje; w katalogu toru albo w jego `apps/web` jest `.env.local`, niezacommitowane zmiany albo otwarty PR
na bieżącej gałęzi (gdy `gh` nie odpowiada — też odmowa); port toru zajęty przez coś innego niż
kontenery tego toru, w tym `next dev` na porcie toru. Jedna odmowa przychodzi po starcie stacku:
gdy `supabase status` toru zwraca URL inny niż `http://127.0.0.1:<port api toru>`, pliku env nie
ma zapisu.

**Env toru to `apps/web/.env.development.local`** w katalogu toru (od FA-A.01 aplikacja siedzi w `apps/web`, `supabase/` zostaje w korzeniu): pierwsza linia `FA_LANE=<tor>`, potem
URL i klucze z `supabase status` tego stacku, `SUPABASE_DB_URL`, `NEXT_PUBLIC_APP_URL` na porcie
toru, atrapy Stripe/Resend z `.env.test`, `RESEND_DEV_FAKE=1`, `EXPERIENCE_V2_ENABLED=true`.
Skrypt wypisuje tylko nazwy. Plik łapie `.gitignore` (`.env*`). Kto go czyta:

| Kto | Co bierze |
|---|---|
| `next dev` | cały plik (Next ładuje go sam w trybie dev) |
| `apps/web/src/tests/setup.ts` | tylko połączenie z bazą: `NEXT_PUBLIC_SUPABASE_URL`, oba klucze, `SUPABASE_DB_URL`; reszta z `.env.test`, więc flagi toru nie zmieniają wyników testów |
| `apps/web/next.config.ts` | port lokalnego Storage dla `next/image` (z `NEXT_PUBLIC_SUPABASE_URL`) |
| `apps/web/playwright.config.ts` | cały plik zamiast `.env.local`, `baseURL` = `NEXT_PUBLIC_APP_URL` |

Bez pliku z `FA_LANE` (główny checkout, CI) wszystko działa jak przedtem: 54421 / 54422 / 3000.
Bezpiecznik testów odrzuca `NEXT_PUBLIC_SUPABASE_URL` i `SUPABASE_DB_URL` z hostem innym niż
`127.0.0.1` / `localhost`.

**Plik env toru jest dla agenta nieczytelny — także po ścieżce bezwzględnej.** Reguły `deny` w
`.claude/settings.json` repo działają względem katalogu, w którym ruszyła sesja, więc plik w innym
worktree czytany pełną ścieżką przechodził (FA-1.67, test na atrapie). Dlatego na PC tj w
`~/.claude/settings.json` (ustawienia użytkownika, **poza repo**) są trzy reguły, decyzja tj 15 XII 2026:

```
"permissions": { "deny": [
  "Read(~/projects/fjordanglers/**/.env*)",
  "Read(~/projects/fjordanglers-*/**/.env*)",
  "Read(~/fa-lane-*/**/.env*)"
] }
```

Obejmują tylko katalogi FA (główny checkout, worktree `fjordanglers-*`, tory `fa-lane-*`), w każdym
podkatalogu; na całą maszynę nie — agenci DCS tworzą i czytają własne `.env.local`. `lane.sh` pisze
plik env normalnie (reguły dotyczą narzędzi agenta, nie skryptów). Nowa maszyna albo nowy katalog
FA poza tymi wzorcami = trzeba dopisać regułę tam, nie w repo. Nie poszerzać bez tj.

Co udowodniono (FA-1.67, atrapy): narzędzie Read jest blokowane po ścieżce bezwzględnej w każdym
katalogu FA. **`cat` po ścieżce bezwzględnej: niezweryfikowane.** W osobnej sesji
(`claude -p --permission-mode default --allowedTools "Bash(cat *)"`) `cat` atrapy w torze T został
odrzucony przez kontrolę uprawnień, ale próba kontrolna poza katalogami FA poszła narzędziem Read,
nie `cat`, więc nie wiadomo, czy odmowa pochodziła z tych reguł (wiersz FA-1.67 w deferred).

**Tor z powrotem po `down`, na tej samej gałęzi.** `lane.sh up` zawsze robi nową gałąź, więc do
wznowienia pracy w torze nie służy. Z katalogu toru:

```
grep -x 'project_id = "fa_<tor>"' supabase/config.toml   # musi trafić — inaczej STOP
supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,realtime,postgres-meta
```

Baza wraca z wolumenu taka, jak była przed `down`; plik env się nie zmienia (te same porty).
Jeśli `grep` nie trafia (ktoś edytował `config.toml` albo zmergował go z `main`), w pliku jest
`project_id = "fjordanglers"` i porty 544xx: każda komenda `supabase` w tym torze trafiłaby w
**domyślny stack**. Wtedy nie startuj — zapytaj tj (skrypt nie ma na to komendy, wiersz FA-1.67
w deferred). Sprawdzone na torze T 15 XII 2026: gałąź bez zmian, `API_URL` na 62421, pięć
kontenerów `fa_t`, domyślny stack nietknięty.

**Docker żyje?** Na Linuksie jest `timeout`: `timeout 10 docker ps --format '{{.Names}}' | head -3`.

**Build obok stacku** jest na PC dozwolony, gdy `free -g` pokazuje w kolumnie `available` co
najmniej 8 GiB. Mniej → najpierw `lane.sh down` własnego toru (cudzych stacków nie zatrzymujemy),
a jeśli to nie wystarcza — STOP i pytanie do tj. Przed krokiem w przeglądarce sprawdź `free -g`
i `docker ps` z tego samego powodu (20 X 2026 maszyna padła na trzech stackach i dwóch `next dev`).

## 10. Lokalne dema i dowody działania (.fa-proofs/)

**Dema nigdy przez prawdziwego dostawcę. Decyzja tj (21 IX).**

Każdy skrypt w `.fa-proofs/` musi:
1. Przerywać na starcie, gdy wymagana flaga fake nie jest ustawiona.
2. Uruchamiać się wyłącznie z odpowiednią flagą fake w env procesu.

**Reguły per kanał:**

| Kanał   | Wymagana flaga         | Co sprawdza adapter               |
|---------|------------------------|-----------------------------------|
| Email   | `RESEND_DEV_FAKE=1`    | Każda ścieżka wysyłki maila: `sendEmail()` (`src/lib/email.ts`), cron `offer-sla`, `channels/email.ts` — każda pyta `isEmailFaked()` (`src/lib/email-fake.ts`); z flagą zwraca fake wynik, bez wywołania Resend |
| WhatsApp | `WA_DEV_FAKE=1`       | (gdy zostanie dodany adapter WA)  |

Na produkcji (`VERCEL_ENV=production`) ustawiona flaga `RESEND_DEV_FAKE` zatrzymuje start aplikacji: `assertNoEmailFakeInProduction()` w `src/lib/env.ts` rzuca błąd z nazwą zmiennej (FA-1.58, decyzja D1). Flaga nigdy nie wycisza maili klientom po cichu.

Skrypty startują z guardem:
```typescript
if (process.env.RESEND_DEV_FAKE !== '1') {
  console.error('STOP: set RESEND_DEV_FAKE=1 before running this proof script')
  process.exit(1)
}
```

**Dlaczego:** Klucz `re_…` w `.env.local` to prawdziwy klucz Resend. Bez flagi każdy
skrypt dowodowy wysyła do prawdziwego API — tak stało się w rundzie 2 FA-1.14, gdzie
wiadomość trafiła na `piotr@example.invalid` przez prawdziwe konto Resend.

Bramka STOP dla agenta: **jakakolwiek wysyłka z `.fa-proofs/` bez odpowiedniej flagi fake
→ STOP** (tak samo jak zapis na prod).

## 11. Środowisko dev (`fjordanglers-dev`)

Projekt Supabase `fjordanglers-dev` (plan Free, **osobna organizacja Supabase**, ten sam region co prod) jest
odizolowaną bazą dla Vercel Preview. Preview wskazuje na dev, nie na produkcję —
wszystkie kliknięcia testowe są bezpieczne.

**Drabina środowisk:** local → dev → prod.

### Odtworzenie środowiska dev

Jeśli projekt dev zostanie usunięty lub uśpiony:

1. Utwórz nowy projekt `fjordanglers-dev` w Supabase Dashboard (plan Free, **osobna organizacja**,
   ten sam region co prod `uwxrstbplaoxfghrchcy` — organizacja prod jest na planie płatnym, Free tam niemożliwy).
2. Wejdź w Settings → Database → Connection string → **Session pooler** (port 5432) → skopiuj URL.
   Zapisz do `~/.config/fa/dev.env` (poza repo, `chmod 600`):
   ```
   DEV_DB_URL='postgresql://...'
   ```
   Cudzysłów pojedynczy wymagany — hasło może zawierać `$`, `&`, `!`, które bez cudzysłowów rozwinęłyby się przez shell przy `source`.
   W każdej komendzie używaj: `set -a; . ~/.config/fa/dev.env; set +a; <command>`.
   Nigdy nie echuj, nie commituj, nie pisz nigdzie indziej.
3. Zastosuj migracje: wpisz nowy URL poolera do sekretu `DEV_DB_URL` w GitHub
   Environment `fev` (Settings → Environments → `fev`), potem uruchom ponownie ostatni
   przebieg `migrate-dev` w Actions (workflow „Deploy DB") — job wypycha wszystkie
   brakujące migracje i wpisuje `migration list` do summary. Ręcznie, tylko gdy
   Actions nie działa (guard blokuje to polecenie agentowi — robi człowiek):
   ```
   set -a; . ~/.config/fa/dev.env; set +a
   supabase db push --db-url "$DEV_DB_URL"
   ```
4. Upewnij się, że `psql` jest zainstalowany (`psql --version`); jeśli nie:
   ```
   sudo apt install -y postgresql-client
   ```
   (pakiet `postgresql-client`, nie `postgresql-client-common`)
   Następnie zaaplikuj seed (jeden raz, all-or-nothing):
   ```
   set -a; . ~/.config/fa/dev.env; set +a
   psql "$DEV_DB_URL" -v ON_ERROR_STOP=1 -1 -f supabase/seed.sql
   ```
   **Backfill `inquiry_events` NIE jest uruchamiany na dev.** Seed tworzy zapytania bez historii zdarzeń — oś czasu na karcie zapytania jest pusta (tak samo jak lokalnie po `db reset` bez ręcznego backfillu).
5. W Supabase Dashboard → Authentication → URL Configuration ustaw:
   - Site URL: główny alias Preview projektu Vercel (`https://<project>.vercel.app`)
   - Allowed Redirect URLs — **zawęzione do tego projektu** (nie `*.vercel.app` — zbyt szerokie):
     ```
     https://fjordanglers-*-tymon-jezionek.vercel.app/**
     https://fjordanglers-git-*-tymon-jezionek.vercel.app/**
     ```
     (scope `tymon-jezionek`, projekt `fjordanglers` — z `vercel ls`, 24 IX 2026)
6. W Vercel zaktualizuj zmienne Preview (`NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) na nowy projekt.

**Plan Free usypia projekt po ~1 tygodniu bez ruchu.** Aby obudzić: wejdź na
`app.supabase.com`, kliknij projekt, Restore. Kilka sekund i jest gotowy.

**Migracje na dev** (od FA-1.20) wypycha job `migrate-dev` w `.github/workflows/deploy-db.yml`
po każdym merge'u do `main`, który zmienia `supabase/migrations/**` albo sam workflow;
sekret `DEV_DB_URL` żyje tylko w GitHub Environment `fev` (deployment branches: `main`).
**`fev` to Environment bazy dev** — tak nazwany przy zakładaniu, a GitHub nie pozwala
zmienić nazwy Environment (decyzja tj 2026-10-22: zostaje `fev`).
Stan dev = summary ostatniego przebiegu (`migration list`). Uśpiony projekt Free czerwieni
job — obudź go i uruchom przebieg ponownie. Agent nie wypycha migracji na dev ręcznie.

### Zmienne Preview po FA-1.18

Klucz | Wartość
`NEXT_PUBLIC_SUPABASE_URL` | dev projekt
`NEXT_PUBLIC_SUPABASE_ANON_KEY` | dev projekt
`SUPABASE_SERVICE_ROLE_KEY` | dev projekt (server-only!)
`STRIPE_SECRET_KEY` | `sk_test_…` (test mode)
`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_test_…` (test mode)
`STRIPE_WEBHOOK_SECRET` | placeholder (brak endpointu Stripe dla Preview — D3)
`RESEND_DEV_FAKE` | `1` (wszystkie ścieżki maili omijają Resend — §10)
`RESEND_API_KEY` | placeholder (nie-działający) — od FA-1.58 `RESEND_DEV_FAKE=1` obejmuje
wszystkie ścieżki wysyłki, więc wysyłki transakcyjne (confirmation, deposit-link, password-reset)
na Preview są udawane (bez błędu i bez wywołania Resend), a nie padają.

Pozostałe zmienne — decyzje tj z FA-1.18 (data + co zrobić przy każdej).

### Gałęzie `chore/*` i buildy Preview

Od FA-1.18 `chore/*` jest usunięte z `git.deploymentEnabled` w `vercel.json`.
Gałęzie `chore/*` dostają Preview tak samo jak `fix/*` i `feat/*`.
Gałęzie, które wciąż nie dostają Preview: `docs/*`, `staging`, `preview`.
Commit, który nie dotyka niczego, co czyta build strony, nie buduje się — Ignored Build Step
(Settings → Git → Ignored Build Step, ustawia tj). Vercel uruchamia tę komendę w `apps/web`
(Root Directory, FA-A.01), stąd ścieżki `../../` (FA-A.02):
```
git diff --quiet HEAD^ HEAD -- . ../../packages ../../package.json ../../pnpm-lock.yaml ../../pnpm-workspace.yaml ../../turbo.json ':(top,exclude)*.md'
```
Build rusza przy zmianie w `apps/web`, w `packages/*` (strona importuje `@fa/db`) i w plikach,
które decydują o instalacji i o przebiegu buildu. **Nie rusza**, gdy commit zmienia wyłącznie
`*.md`, `docs/`, `supabase/`, `scripts/`, `.github/`, `.claude/` albo inną aplikację.
`scripts/vercel-ignore-build.sh` zawiera tę samą logikę (do sprawdzenia na dowolnym commicie:
`scripts/vercel-ignore-build.sh <ref> [web|admin]`), ale Vercel używa komendy wpisanej w ustawieniach.

Nowy panel (`apps/admin`, FA-A.03) to osobny projekt w Vercelu z Root Directory `apps/admin`. Ma tę
samą komendę Ignored Build Step: `.` znaczy tam `apps/admin`, więc zmiana w jednej aplikacji nie
buduje drugiej, a zmiana w `packages/*` albo w plikach instalacji buduje obie.
