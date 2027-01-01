# Architecture

Target state after the rebuild, and the rules that get us there. For *why*, see `adr/`.
For *when*, see `REBUILD_PLAN.md` §8. Stage numbers below refer to that plan.

## 1. Shape

```
fjordanglers/                           (monorepo from stage 2)
├── apps/
│   ├── web/      fjordanglers.com — (marketing) (angler) (guide) + api/webhooks
│   └── admin/    admin.fjordanglers.com — (review) (crm) (analytics) (supply) (content) + api/cron
├── packages/
│   ├── db/       Supabase: migrations, generated types, client factories, zod row schemas
│   ├── core/     domain: auth guards, repositories, use-cases, state machine, events, metrics catalogue
│   ├── ui/       brand tokens, primitives, Tailwind preset, chart components
│   └── config/   eslint / tsconfig / prettier
└── services/whatsapp-bridge/   legacy PM2 service, to be retired when Meta Cloud API covers all traffic
```

Until stage 2 the same responsibilities live in one Next.js app: `packages/db` is
`db` (since FA-A.02), `packages/core` holds the inquiry engine (since FA-A.05, §2a) and
`src/actions/*` + the rest of `src/lib/*` are the remaining `core`, `src/app/admin/*` is `admin`, the rest is
`web`. The rules below apply to those directories today with the same force.

## 2. Data-layer rules

- **Apps never talk to Supabase.** `apps/*` import from `@fa/core` only. `@fa/core`
  imports `@fa/db` only. ESLint enforces: `@supabase/*` allowed only in `packages/db`;
  the string `.from(` allowed only in `packages/core`.
- **One repository file per table.** `packages/core/<domain>/<table>.repo.ts`. A new
  `.from('x')` anywhere else fails lint. This is what makes "where is this table used"
  answerable in one grep.
- **Guards before service role.** Every use-case that writes starts with
  `const actor = await requireAdmin()` / `requireGuide()` / `requireToken(kind, token)`.
  Only after that does it obtain a service-role client. Server actions in apps are one-
  line wrappers around use-cases. Layout-level role checks are UX, not security.
- **Reads for public pages** use the anon client + RLS + cache tags
  (`experience:<slug>`, `guide:<slug>`); reads for admin use the service client after
  `requireAdmin()`. Same repository, different client passed in.
- **Types are generated in CI** from migrations. `as any` is a lint error in
  `packages/core`.

## 2a. What is in `@fa/core` (FA-A.05, FA-A.06)

The inquiry engine, used by the website, the webhooks and both panels:

| Import | What it does |
|---|---|
| `@fa/core/inquiries/*` | `create` (the one insert path), `state` (`transition()`), `history` (backdated facts), `ai-pass` (the AI pass after every message, §4) with its rules in `ai-phase-rules`, `guide-asked`, `funnel-facts`, `qualified`, `brief*`, `trip-*`, `header-trip`, `experience-lookup`, `list` (the Inquiries list of the new panel), `deposit`, `deposit-fallback` |
| `@fa/core/events/*` | `emit` (`emitEvent()`), `types` (the event types) |
| `@fa/core/messages/send` | `sendMessage()`, the one path for an outbound message |
| `@fa/core/channels/*` | `email`, `whatsapp`, `instagram` adapters, their contract (`types`) and settings (`config`) |
| `@fa/core/ai/*` | `inquiry-agent` (classifies a new inquiry), `read-inquiry` (reads the thread: phase, summary, trip), `draft-reply`, `judge-reply`, `auto-send` (the agent's reply: draft → judge → daily cap → send or hold) with its rules in `auto-send-guards`, `extract-trip`, `knowledge`, `draft-deposit-link`, settings (`config`) |
| `@fa/core/stripe/deposit-link` | `createDepositLink()`, `updateDepositLinkDetails()`, `deactivateDepositLink()` — the only place that creates a payment link |
| `@fa/core/stripe/client` · `product-details` | `createStripeClient(secretKey)` · limits and checks of the product name and description |

The Stripe webhook routes stay in `apps/web`: their addresses are set at Stripe.

**Dependencies.** `@fa/db`, never an app, `next/*` or `@supabase/*` (ESLint, `eslint.boundaries.mjs`).

**How configuration reaches it.** As arguments. The package reads no environment variable and
holds no provider client:
- `sendMessage(client, params, channels)` — `ChannelConfig` (`channels/config.ts`): the sender and
  key for Resend, the WhatsApp and Instagram settings, and the app's "do not really send" switch;
- `recordPastPayment(client, id, input, deps)` — `RecordPastPaymentDeps`: switch off a Stripe
  payment link, look up a past EUR rate. The new panel has no Stripe key: its dependency is a call
  signed with `PANEL_SITE_SECRET` to `/api/deposit-link-off` in `apps/web`, which only switches off the
  link that the named inquiry holds (FA-A.23);
- `autoSendReply(params, deps)` — `AutoSendDeps`: `AiConfig` (`ai/config.ts`: the Anthropic key and
  the daily auto-send cap, 20 when not set) and the same `ChannelConfig`;
- `classifyInquiry`, `draftReply`, `judgeReply`, `draftDepositLinkMessage`, `extractTripDetails` — the
  Anthropic key as an argument. Models, prompts and thresholds are code, not settings;
- `createDepositLink(client, params, deps)` — `DepositLinkDeps`: the Stripe client, the site address
  for the redirect after payment, `AiConfig`. `params` carries the actor; the caller has checked them;
- `runInquiryAiPass(client, id, deps)`, `runDueInquiryAiPasses(client, deps)` — `AiPassDeps`: the
  Anthropic key and `FunnelDeps`. The app checks the switch `AI_PHASE_ENABLED`, not the package;
- `transition(…, { funnel })` — `FunnelDeps`: today's EUR rate, and whether what the AI read may be used.

None has a default, so a caller that forgets them does not compile. `apps/web` builds them all in
`src/lib/core-deps.ts`; `apps/admin` builds its two (funnel facts, past payment) in its own file of that name.

**Server-only.** `./messages/*`, `./channels/*`, `./ai/*`, `./stripe/*` and `inquiries/list` have no `browser` export in
`package.json`: a client component that imports them fails the build. The one exception is
`stripe/product-details`, plain checks that the link form uses. `inquiries/create` and `experience-lookup` go
through `@fa/db/server`, which needs `next/headers`. The rest of `inquiries/` and `events/` is plain
logic (labels, limits, types) that client components do use.

## 3. Events

Every domain mutation emits an `inquiry_events` row **in the same transaction**. The
emitter is part of the repository method, not something the caller remembers to do.
Events are never a separate manual step: they are a side effect of sending, receiving,
transitioning or paying. If a fact can only reach the table by someone "logging it later",
the design is wrong — the action itself has to happen in the app.

```
inquiry_events(id, inquiry_id, type, from_status, to_status,
               actor_kind ∈ {admin,guide,system,agent,angler}, actor_id,
               channel ∈ {email,whatsapp,instagram,stripe,app} NULL,   -- where it happened
               source  ∈ {app,webhook,cron,backfill,import},            -- how it got here (import: copied from a screenshot)
               message_id → messages.id NULL,                           -- for message.* types
               payload jsonb, occurred_at, created_at)      -- append-only, no UPDATE/DELETE policy
```

`source` matters for the next months: metrics must be able to tell an event the app
produced from one a backfill guessed. The event type catalogue is `REBUILD_PLAN.md`
Appendix C. Adding a type means adding it there and in `packages/core/src/events/types.ts` in the
same PR. `occurred_at` is separate from `created_at` so backfills can carry the real time.

Every `status.changed` written by `transition()` carries `facts` for the funnel (FA-A.21): location,
party size, trip length and value (cents, currency, the EUR rate of that moment), each only when known.
People, days and country: what the AI read in the thread wins over the form, and a number of people that a
person corrected (it differs from the form) wins over both. An unreadable fact never blocks the change.

This table exists from stage 1 and is written to **before anything reads it**.

## 3a. Messages — one thread per inquiry, every channel

```
messages(id, inquiry_id, channel ∈ {email,whatsapp,instagram},
         direction ∈ {inbound,outbound},
         counterpart ∈ {angler,guide}, counterpart_id NULL,     -- guide id when known
         external_id UNIQUE NULL,                                -- provider message id (idempotency)
         thread_key NULL,                                        -- email Message-ID chain / wa conversation
         body, subject NULL, media jsonb,
         status ∈ {draft,queued,sent,delivered,read,failed,received},
         sent_by NULL,                                           -- admin uid for outbound
         drafted_by ∈ {admin,agent} NULL,                        -- who wrote the text
         occurred_at, created_at)
```

The inquiry page shows this thread and is the only place messages are written or sent.
Channel adapters live in `packages/core/src/channels/<channel>.ts` and expose the same interface
(`send`, `parseInbound`, `canSendFreeform`); the WhatsApp adapter enforces Meta's 24-hour
window (outside it, `send` requires a template). The Instagram adapter implements the
interface but stays disabled until Meta app review — absence of keys is a config state,
not an error. Inbound that cannot be matched to an inquiry lands in `unmatched_messages`
and is matched from the app, which then moves it to `messages` and emits `message.received`.

**Every path that stores a message starts one AI pass** (FA-A.21), after the response and after the
auto-reply, through `apps/web/src/lib/inquiry-ai.ts`: the form, `email-inbound` (in and the outbound
copy), `whatsapp`, sending from the app and matching (once per batch). A new path has to call
`scheduleInquiryAi()` too; what is missed, `/api/cron/inquiry-ai` catches up for open inquiries.

`lead_messages` and `inquiry_messages` are migrated into `messages` and dropped in stage 1.

## 3b. Offers — a separate object, several options

An offer is what the guide proposed for this inquiry, and it usually comes with
variants (3 days / 5 days, lodge / camp). It is **not** a set of `offer_*` columns on
`inquiries` (those are legacy, dropped in stage 4).

```
offers(id, inquiry_id, guide_id NULL, source_message_id → messages.id NULL,
       status ∈ {draft,presented,accepted,declined,superseded}, notes, created_by, created_at)
offer_options(id, offer_id, label, price_cents, currency, date_from NULL, date_to NULL,
              party_size NULL, includes jsonb, notes, is_accepted bool default false)
```

Marking an inbound guide message as "this is the offer" creates an `offers` row with its
options typed in by the admin; presenting it to the angler emits `offer.presented`
(`payload.offer_id`); the angler's answer marks one option `is_accepted` and emits
`offer.accepted` (`payload.option_id`). A new offer for the same inquiry supersedes the
previous one; history stays.

## 4. Inquiry state machine

A phase says **whether the client replied and who we are waiting for**, not a step in a linear
pipeline, because the angler and the guide conversations run in parallel and loop (FA-A.20).

```
new ─▶ qualifying ◀─▶ waiting_guide ◀─▶ offer_presented ─▶ awaiting_payment ─▶ paid ─▶ completed
 └─────────────────▶ waiting_guide  (lead arrives with a complete brief)
any phase before payment ─▶ postponed (with a date) ─▶ the phase it came from
                                                     └▶ paid   (only when the client's deposit arrives)
any phase except completed ─▶ lost | cancelled
lost ─▶ qualifying | waiting_guide | offer_presented   (restore — the angler came back)
lost ─▶ postponed (with a date) ─▶ qualifying           (they will come back later, FA-A.47)
lost, client went silent ─▶ paid                        (only when the client's deposit arrives)
```

| status | label | meaning | typical trigger |
|---|---|---|---|
| `new` | New | the client has not replied yet, even if FA wrote | `inquiry.created` |
| `qualifying` | Collecting info | the client replied, we collect the details | first message from the client (automatic) |
| `waiting_guide` | Waiting guide | we asked a guide for availability/price | a request sent from the panel; the AI, when we wrote to a guide or told the client we are asking one |
| `offer_presented` | Offer presented | angler has a concrete offer | `offer.presented`; the AI, when our delivered message holds the price |
| `awaiting_payment` | Awaiting payment | payment link sent | `payment.link_sent` |
| `paid` | Paid | deposit received | `payment.received` |
| `completed` | Completed | trip happened | by hand |
| `postponed` | Postponed | the client comes back on a given date | the AI, when the client says when; always with a date |
| `lost` | Lost, or Went silent when `lost_reason_code = 'client_silent'` | we did not win it; can be restored into the loop (FA-1.76) | the AI, when the client resigns; the cron, when the client stopped answering (§4.0); `inquiry.lost` |
| `cancelled` | Cancelled | terminal | manual |

Loops between `qualifying`, `waiting_guide` and `offer_presented` are allowed in both
directions, all three ways (angler changes dates after seeing an offer → back to the
guide), and `awaiting_payment` can fall back into that loop while nobody has paid yet.
The money path is strict: `paid` is reachable **only** from `awaiting_payment` (one exception, a
deposit that arrives while the inquiry is postponed or went silent, see below);
`awaiting_payment` only from `offer_presented`; `completed` only from `paid`.
`lost` is restored only into the loop (`qualifying`, `waiting_guide`, `offer_presented`;
FA-1.76, tj D5 a) or to `postponed` with a date, never by hand to `awaiting_payment` or `paid`, and
leaving it clears `lost_reason_code` / `lost_reason`. `completed` and `cancelled` have no way out.

**A message from the client** goes through one function, `applyAnglerMessage()`
(`inquiries/incoming-message.ts`), called by the e-mail and WhatsApp webhooks and by both
matching actions, with the AI agent on or off: `new` → `qualifying` (actor `system`); in
`postponed` the phase and the date stay and `postponed_client_wrote_at` is set — a human decides; from
Went silent the inquiry goes back at once to the phase it came from (`awaiting_payment` → `offer_presented`,
`new` → `qualifying`). A classic Lost stays Lost.

**Postponed** keeps `postponed_until` and `postponed_from` on the row
(`inquiries_postponed_check`: set exactly while postponed) and returns only to
`postponed_from`. The date can be changed in place (`changeReturnDate()`, event
`inquiry.return_date_changed`, FA-A.23). A client who pays a live link while postponed ends in
`paid` whatever phase it was postponed from (tj, 2026-12-20): from `awaiting_payment` through that
phase, both steps logged; from an earlier one straight to `paid`. Only `transitionToPaid()` does
that; `transition()` and every manual choice still refuse `postponed` → `paid`.
Postponed inquiries are not open deals and not overdue in `offer-sla`.

**Handover is not a phase.** It is a tick — `handed_over_at`, `handed_over_by` — set by
`markHandedOver()` with the `contacts.exchanged` event; the phase stays `paid`. The retired
status value `handed_over` means `paid`: read a status through `canonicalStatus()`.

`transition(client, inquiryId, to, { actor, reason, channel? })` in
`packages/core/src/inquiries/state.ts` validates the edge, updates `status`, recomputes
`stage_reached`, emits `status.changed`. Webhooks, the agent, the admin `StatusChanger`
and any cron call the same function.

**The AI sets the phase and writes the summary** (FA-A.21, switch `AI_PHASE_ENABLED`, off by default).
After every message `runInquiryAiPass()` sends the thread to Claude once and gets a proposed phase, the
message that justifies it, a summary in Polish and the trip data. `decidePhase()` decides, not the model:
- it may set only Collecting info, Waiting guide, Offer presented, Lost and Postponed, and changes
  nothing in Paid, Completed, Cancelled and Postponed; from Lost it goes only to Collecting info or Postponed, and it never chooses "client went silent";
- the evidence must be of the right kind (our delivered message with the quoted price; the client's own
  message for Lost, Postponed and reopening; our question is enough to go back to Collecting info from Waiting
  guide, Offer presented or Awaiting payment, when the client has written since that phase began) and newer than the last change a person made;
- the edge must be in the table above; the AI never goes round through another phase.
A refused proposal leaves the phase and is logged with a code; the summary is saved anyway. The summary also
says whose move it is (`details.whose_move`: us, client, guide or nobody), which §4.0 uses. It
lives in `inquiry_ai_summaries` (`02-data-model.md`), numbered so that an older pass cannot overwrite a
newer one. After the switch is turned on, the cron gives every open inquiry one pass, 5 per 10 minutes.

With the auto-reply on, the reply is decided first, on the phase before the pass. The reply agent answers
only in `new` and `qualifying`, so it goes quiet once the AI moves the inquiry on — also after its own
"we will check with our guides" — and may answer again when the AI returns it to `qualifying`.

### 4.0 "Dziś", "Waiting for us", follow-ups and Went silent (FA-A.47)

`standingOf()` in `packages/core/src/inquiries/follow-up.ts` is the only place that decides them. It is pure and
works from messages, events and the last AI summary (`readStandingFacts()` in `standing.ts`), so nothing is kept
by hand; the list, the card, the drafts and the cron all use it. The days are the constant `FOLLOW_UPS` there,
counted as calendar days in Europe/Warsaw from our previous unanswered message. While we wait for the
client, the row and the card show two other counters, which decide nothing: the days since the client's own last
message (without one, since the inquiry came) and the days since ours, left out when the client wrote last. They are
worked out once, in `silence`, and a due follow-up carries the same two numbers.

- **"Dziś"** = the client is owed a reply, or a follow-up is due (to the client, to the guide after a day, after a
  return from Postponed, or the last one of Went silent). **"Waiting for us"** = the client is owed a reply. The
  AI's `whose_move` counts only when the summary was read after the client's last message; for summaries without
  the field `whose-move.ts` reads the Polish next step. When unsure, the client who wrote last is owed a reply.
- **The step of a message** is written with it: `message.sent.payload.follow_up`, or `message.follow_up_set` for
  a message a database function stored. Messages without either are counted by their days. An offer or a payment
  link, and every message from the client, starts the count again.
- **Went silent** = `lost` with `client_silent`; `lostKindOf()` says which kind of Lost a row is. The cron
  `/api/cron/went-silent` (10 5 * * * UTC) moves an inquiry whose recorded third follow-up went unanswered. One
  last follow-up is due 16 days later; "No follow-up" (`inquiry.follow_up_skipped`) takes it off. Inquiries lost
  before this release have no last follow-up due.
- **Drafts**: `packages/core/src/ai/follow-up-prompt.ts` holds the texts, one block per step. A follow-up is
  written without the guide's messages and rates, so their price cannot reach the client. Nothing is sent by itself.

### 4.1 Mapping from the ten legacy statuses (migration, one-off)

| legacy | new |
|---|---|
| `pending` | `new` |
| `in_negotiation` | `qualifying` |
| `waiting_for_guide_offer` | `waiting_guide` |
| `offer_sent` | `offer_presented` |
| `waiting_for_deposit`, `deposit_sent` | `awaiting_payment` |
| `deposit_paid` | `paid` |
| `completed` | `completed` |
| `lost`, `cancelled` | unchanged |

Legacy values are kept in the CHECK as deprecated until stage 4 drops them; this is
independent of FA-1.05, which backfills *events* into `inquiry_events`, not status values.

## 5. Money

Integer cents + `currency` on every amount from stage 4 (`offers`, `payments`, `deals`,
`ad_campaigns`, `fixed_costs`, `manual_cost_entries`). `deals.fx_rate_pln` is frozen at
recognition (`recognized_at`) from `fx_rates` (daily NBP/ECB cron). Presentation converts;
storage never does. The commission counter toward 80 000 PLN must not move when EUR/PLN
moves.

## 6. Metrics layer

- `inquiry_events` — everything about time, funnel and effort.
- `metric_snapshots(metric_key, period_start, period_end, granularity, value, unit, source)`
  — everything the DB does not know (GA4, Instagram, manual). Unique per key/period/source
  so cron upserts are idempotent.
- Six materialised views refreshed nightly (`mv_inquiry_facts`, `mv_weekly_metrics`,
  `mv_monthly_cohorts`, `mv_guide_performance`, `mv_destination_status`,
  `mv_channel_costs`). Screens read views; they do not compute in TypeScript.
- `packages/core/metrics/` — the catalogue: key, name, unit, formula, target, source,
  FigJam section. Every number on every admin screen has a key here. The number in the
  panel, in a report and in Notion comes from the same definition.

Full metric list with formulas: `REBUILD_PLAN.md` §7.

## 7. Auth model

Supabase Auth. `profiles.role ∈ {admin, guide}` is the only thing `profiles` is for.
Guides are linked by `guides.user_id`; a guide row can exist without a user (beta
listing). Token pages (`/offers/[token]`, `/reviews/[token]`, `/guide-intake/[token]`)
authenticate by token + expiry, never by session. Admin app and web app share the
Supabase project; `apps/admin` refuses any session whose role is not `admin`.

## 8. Integrations and where their handlers live

| Integration | Entry point | Handler (core) | Notes |
|---|---|---|---|
| Stripe Checkout (deposit) | `apps/web/api/webhooks/stripe` | `core/payments/webhook.ts` | Idempotent on `payments.provider_session_id`; idempotency key must not include `Date.now()` |
| Resend inbound e-mail | `apps/web/api/webhooks/resend` | `core/messaging/inbound.ts` | Dedupe on `messages.external_id` |
| Meta WhatsApp Cloud | `apps/web/api/webhooks/whatsapp` | same | same |
| Anthropic inquiry agent | called from `packages/core/src/ai/` | — | Gated by `AI_AUTO_REPLY_ENABLED` (strict `'true'`/`'false'` enum, not `z.coerce.boolean`). Daily auto-send cap: `AI_AUTO_SEND_DAILY_CAP` (default 20 since FA-1.72, default defined in `packages/core/src/ai/auto-send-guards.ts`) |
| Google Ads API | `apps/admin/api/cron/sync-google-ads` (GET) | `core/ads/sync.ts` | Vercel cron sends GET |
| GA4 Data API | `apps/admin/api/cron/sync-ga4` | `core/metrics/snapshots.ts` | stage 5 |
| NBP/ECB FX | `apps/admin/api/cron/fx-rates` | `core/finance/fx.ts` | stage 5 |

## 9. What is deliberately not in the architecture

Stripe Connect and payouts; a CMS in the database for blog or landing pages (they are
files); a CRM for brand partnerships (that is a Notion list); PostGIS (geo is computed
in JS on a handful of rows); real-time subscriptions (nothing needs them).
