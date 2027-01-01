---
id: FA-A.47
title: "Dziś", follow-ups and Went silent in Inquiries
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.47-today-followups
pr: 366
depends_on: [FA-A.46]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h:
owner: tj
---

# FA-A.47 — "Dziś", follow-ups and Went silent in Inquiries

## Kontekst — przeczytaj przed startem
- CLAUDE.md, docs/03-conventions.md, docs/05-agent-operations.md, docs/01-architecture.md §3–4: rules, STOP gates, report format, events and phases
- docs/tasks/FA-A.20.md, FA-A.21.md, FA-A.22.md, FA-A.24.md, FA-A.25.md, FA-A.46.md: what I approved earlier for phases, the AI pass, the list, the reply and reminders. Where they differ from this prompt, this prompt wins.
- packages/core/src/inquiries/follow-up.ts, list.ts, card.ts, apps/admin/src/lib/inquiry-list.ts, components/inquiries/inquiry-list.tsx, summary.tsx: "Dziś", "Waiting for us" and the next step
- packages/core/src/ai/read-inquiry.ts, inquiries/ai-pass.ts, ai-phase-rules.ts: what the AI reads, writes and may move
- packages/core/src/ai/draft-reply.ts, draft-reply-prompt.ts, knowledge.ts, components/inquiries/composer.tsx: drafts
- packages/core/src/inquiries/state.ts, incoming-message.ts, postponed-return.ts, apps/web/src/app/api/cron/postponed-return/, apps/web/vercel.json: phases, a client's message, the pattern for a daily move
- The active "tone", "instructions" and "destination" entries of `agent_knowledge` on production (SELECT)

Do not guess what isn't in these files. Report missing information instead of inventing it.

## Cel
"Dziś" shows only what I have to do today: something new, or a follow-up that is due. Each follow-up has its day and its purpose, and the AI drafts the right one from the conversation. A client who stops answering lands in their own group and gets one last message about a month later.

## Jak to ma wyglądać
Agreed with me on 2026-12-30. Keep the present layout of the list and the card; reuse existing components. Interface texts in the language used beside them now. Nothing is ever sent by itself: the AI drafts, I read and send.

**1. "Dziś" and "Waiting for us"**
- "Dziś" shows only two kinds of threads. Something new: a new inquiry nobody has answered yet, or the client wrote last and we owe the reply, in any open phase. Or a follow-up is due: to the client by the table in point 2, to the guide in Waiting guide after 1 day as today, or the inquiry came back from Postponed.
- "Something new" and a due follow-up stay in "Dziś" until I act, also on the following days.
- An inquiry where we wait for the client is in neither "Dziś" nor "Waiting for us". It stays in "Active". A New inquiry we have already answered behaves like Collecting info.
- If the client wrote last but only to say they will come back to us, we wait: it is not in "Waiting for us", and the silence counts from that message, so it returns to "Dziś" and never disappears.
- When a row is in "Dziś" because of a follow-up, its next step says what to send, never "Czekaj na odpowiedź klienta".

**2. Follow-ups: when**
- Days are calendar days in Europe/Warsaw, each counted from our previous message that the client has not answered. A late follow-up moves the later ones.

      Phase                    1st          2nd          3rd            to Went silent
      New (answered), info     2 days       +3 (day 5)   +5 (day 10)    +4 (day 14)
      Offer presented          3 days       +4 (day 7)   +4 (day 11)    +3 (day 14)
      Awaiting payment         2 days       +3 (day 5)   +5 (day 10)    +4 (day 14)
      Went silent              one last follow-up 16 days after it got there (about day 30)

- Waiting guide has no client follow-ups, because the client waits for us. Postponed has none until its date; after it comes back, the ladder starts from my first message.
- The ladder starts from the beginning when the client writes, and when an offer or a payment link goes out. Our message counts as a follow-up only when it goes out at least 2 days after our previous one, so a quick "I forgot to add" is not one. Automatic mails never count. A message sent any way counts, also "SMS from my phone".
- The row in "Dziś" and the card say which one is due: "Follow-up 2 of 3 · silent 6 days". After I send it, the row leaves "Dziś".
- An old thread with three or more such messages from before this release shows "Follow-up 3 of 3" and waits for my decision; it is never moved by itself.
- An unpaid inquiry with an active payment link follows the "Awaiting payment" row, also when its phase is still an earlier open one (the old panel can create a link without moving the phase). Its phase is not changed by this. Add a unit test for it.

**3. Follow-ups: what they say**
- In Reply, when a follow-up is due, "Generate draft" writes that follow-up. I can switch to an ordinary reply or another step, and add my hint.
- The AI writes from: the whole conversation and the form; the phase; the last thing we asked or proposed and what is still open; the current offer (dates, days, people, client price) and whether a payment link is active; the client's requested dates and how far away they are; the follow-ups already sent, so it does not repeat them; the knowledge and tone entries; my hint. It never invents a fact, a price, a free date or a deadline, and never writes the guide's price.
- All in English, as a reply in the same thread. The first three get shorter; the last one is the longest.
  Rules for all four: build on the client's emotion, taken from what they actually wrote; if the thread shows none, name the situation, not a feeling. Always a guess ("it seems", "it sounds like"), never a statement about them. One question per message. Never a password to reply with (no "just reply yes", no "still on"), no guilt, no closing announcement, no invented deadline, no discount offered. The examples show the tone; the model adapts them and does not paste them.
  1. Name the emotion. Purpose: the client feels understood. A positive one if they wrote with enthusiasm, a difficult one if something seems to hold them back; then one open question. Examples: "It sounded like you were really looking forward to this one. What's the part that still feels open to you?" / "It sounds like there's a lot to line up before a trip like this. What's the part that still feels open to you?"
  2. Hand over the initiative. Purpose: the client sets the terms. Assume something we sent did not fit and ask what would have to be different. Do not defend the offer and do not recommend again. Example: "It seems like something in what I sent didn't quite fit. What would have to be different for this to feel like the right trip for you?" Or, only when our last message really was long or pushy: "I have a feeling we sent you a bit too much at once." After a payment link the feeling is unease before paying: "It seems like something about the booking doesn't feel settled yet. What would help you feel comfortable with it?"
  3. A question that is easy to answer "no". Purpose: refusing feels safe, and either answer helps us. One sentence and nothing else. Example: "Have you given up on fishing Southland this season?" "No" resumes the conversation; "yes" makes it Lost with the real reason.
  4. Last one, about day 30, to clients who went silent. Purpose: give a client who was only starting to plan a rough picture of the trip, without a full offer. It does not mention the silence. As many confirmed details as fit the client: approximate price with its unit and number of anglers, what it includes, how a day runs, the season, what is not included. Then one question where "yes, too early" is a good answer and leads to Postponed: "Is it still too early to talk about rough dates?"
     Source of the details: the active knowledge entry for the country (day trips in New Zealand, Iceland and Chile are covered today), never an average of other clients' deals and never a day price multiplied into a trip price. If the client already got an offer, use the figures of that offer instead, so two prices never compete. Without a confirmed price, write the rest without a price; without an entry for the country, only the question. "Do not quote" items stay out. If the requested dates have passed, it asks about the next season. After it we stop.
- As an SMS the same purposes hold, in one or two sentences; the last one keeps only the price and the season.
- I may still polish these texts, so they live in one place in the code, one block per step.

**4. Two kinds of Lost: "Lost" and "Went silent"**
- Lost = the client said no or it could not work: price, changed plans, another operator, no guide and so on. It stays in "Closed" and never asks for a follow-up.
- Went silent = the client stopped answering. It has its own tab, "Went silent", beside Postponed and Closed, and its own label on the row and the card instead of "Lost". The row shows since when, from which phase, and when the last follow-up is due or that it was sent.
- An inquiry gets there by itself, in the morning, when the third follow-up has gone unanswered for the days in the table. Without a third one sent after this release it never moves: the third one waits in "Dziś". I can also move one there by hand, by choosing Lost with the reason "Client went silent"; its last follow-up is then due 16 days later too.
- On the day of the last follow-up it is in "Dziś" as "Last follow-up", and also in the "Went silent" tab. There I either send it or click "No follow-up"; either way it leaves "Dziś" for good.
- When a client from this group writes, on any channel, the inquiry goes back at once to the phase it came from (from Awaiting payment to Offer presented, from New to Collecting info) and is in "Dziś" as something new. An active payment link stays active; if they pay it, the inquiry becomes Paid.
- From Lost, of either kind, an inquiry can go straight to Postponed with a date: I can do it by hand, and the AI can when the client writes that they will come back later. On that date it returns to Collecting info.
- The inquiries that are Lost today with the reason "Client went silent" appear in the new tab without a last follow-up in "Dziś", so dozens of old ones do not flood it. I can open one and generate the last follow-up myself. Those without a reason stay in Lost.

## Zakres
- [x] Read the current state of everything above in code, and the active knowledge entries on production.
- [x] Whose move it is, as data: add it to the AI's answer (us, client, guide or nobody) and save it with the next step in the existing jsonb. Use it only when that summary was read after the client's last message. For older summaries, a small tested fallback from the Polish text; when unsure, the client wrote last = we owe the reply.
- [x] One place in @fa/core decides "Dziś", "Waiting for us" and which follow-up is due; the list and the card use the same rule. The table of point 2 is one constant, in place of the client thresholds in FOLLOW_UP_THRESHOLDS. The step is worked out from messages and events, not kept by hand; the `message.sent` event of a counted follow-up carries its step, so I can later compare the steps.
- [x] Drafts: the step, the offer facts and the earlier follow-ups go into the draft prompt as a section of its own, built in code. It says that it replaces the follow-up ladder of the tone entry for this message. Do not change the knowledge entries on production: put the proposed new wording of that paragraph in the report, and I will paste it in the panel.
- [x] Went silent = `lost` with `lost_reason_code = 'client_silent'`: no new phase and, as far as I can see, no migration; the date and the earlier phase come from the event log. One function says which kind of Lost a row is, and everything uses it. The AI still never chooses this reason.
- [x] A daily move by cron on the pattern of `postponed-return`: through `transition()`, safe to run twice, skipping one where anybody wrote in the meantime.
- [x] A client's message brings a Went silent inquiry back, in `applyAnglerMessage()`, so every channel does the same; a payment on it leads to Paid, in `transitionToPaid()`. Classic Lost behaves as before in both.
- [x] Lost → Postponed in the transition table, for a person and for the AI, with Collecting info as the phase to return to.
- [x] "No follow-up" is saved as an event.
- [x] Reports that count Lost or loss reasons (the old panel's weekly numbers, Numbers) and the old panel's screens keep working and count both kinds as before. Check it and say so.
- [x] Update docs/01-architecture.md §4, docs/REBUILD_PLAN.md Appendix C and the header comments to match; remove what this replaces.

## Gotowe, gdy
- [x] Unit tests of point 1: New answered by us today (in neither), New unanswered, client wrote last in every open phase, client wrote last but we wait, a summary older than the client's last message (ignored), a summary without the new field, silence at the threshold and one day before it, back from Postponed today and still unanswered the next day, Waiting guide. Red proof: "New answered by us" fails on the old rule.
- [x] Unit tests of the ladder: each row of the table; the client writes and it starts again; an offer goes out and it starts again; two messages of ours one day apart count once; an automatic mail does not count; a late follow-up moves the next one; an old thread with four messages shows the third; a clock change does not shift a day.
- [x] Tests of drafts (fake model): the prompt carries the right step, the offer's client price and the earlier follow-ups, and never the guide's price; an ordinary reply has no follow-up section; the last follow-up uses the offer's figures when there is an offer, else the country's entry, and carries no price when neither has one. Red proof: the test for the guide's price fails when it is added.
- [x] Twelve sample drafts for my reading: 4 steps for 3 made-up inquiries (one without an offer, one with an offer, one with a payment link), written by the real model if this environment has a key for it. If it has none, say so and give me the assembled prompts instead; do not write the samples yourself.
- [x] Tests of Went silent: moved on the day from the table and not one day earlier, for each phase; not moved without a third one sent after the release, nor when the client wrote; run twice, moved once; a client's message returns it to the right phase from each phase; a payment makes it Paid; the last follow-up is due after 16 days, once, and never for classic Lost nor for one lost before this release; "No follow-up" removes it from "Dziś". Red proof: classic Lost stays Lost when the client writes, and still refuses a payment, as today.
- [x] Tests of Lost → Postponed: by hand and by the AI, without a date refused, back in Collecting info on the date; the loss reason is cleared.
- [x] Red proof: the new cron route refuses a call without the secret, and "No follow-up" refuses a guide, an angler and an anonymous caller.
- [x] A read of production (SELECT) run through the new rule, before and after, as counts and short inquiry ids only: what is in "Dziś" and why, with which follow-up, and in "Waiting for us"; how many the first morning run would move. I expect zero moved. No row whose next step is to wait is in either, apart from due follow-ups.
- [x] Browser test: a due follow-up is drafted, sent with the fake provider and leaves "Dziś"; the "Went silent" tab; "No follow-up".
- [x] Everything FA-A.46 added works as before; its tests pass. A test changed on purpose is listed in the report with the reason.
- [x] Screenshots at 1440 px and 390 px of each changed screen, with data, empty and with an error; nothing runs past the edge.
- [x] Commands under Verification and CI are green. Accepted by tj (2027-01-01) in this form: CI green on the head commit, and the new browser test `follow-ups.spec.ts` green. Of the nine other failures in the browser suite, four pass alone and five expect a fixed year, which this PR did not cause; those five stay in `docs/deferred-tasks.md` for the next task in the panel.

## Poza zakresem
- Sending anything without my click; turning Twilio on.
- The knowledge entries on production, including prices for multi-day trips and for countries without an entry: I add these myself later.
- The payment link, Ask guide, SMS from my phone and the calendar from FA-A.46.
- Other screens of the new panel, new charts of follow-up results.
- Rewriting old AI summaries or old Lost inquiries on production.
If anything on this list blocks progress, stop and ask.

## Bramki STOP
- Live preview before review: tj looks at the panel on the local port and answers.
- A migration, if one turns out to be needed: stop and say why. None is expected.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-31 · one pure function `standingOf()` over facts read by one query fragment; list, card, drafts and cron call it · the same answer everywhere · rejected: a column with the step (kept by hand, needs a migration)
- 2026-12-31 · `whose_move` goes into the summary's existing `details` · no migration · rejected: an own column
- 2026-12-31 · `message.follow_up_set` as a separate event for messages that database functions store (screenshots, linked mails) · the event log is append-only and those functions write `message.sent` themselves · rejected: changing the functions (a migration)
- 2026-12-31 · `follow_up: 0` is recorded when a message would count by its days but answers the client or keeps a promise · otherwise it would be counted later by days · rejected: leaving it out
- 2026-12-31 · the move to Went silent stores `last_follow_up_on` in the event; without it no last follow-up is due · it tells old losses from new ones without a release date in the code · rejected: a fixed date
- 2026-12-31 · the morning move needs a third follow-up recorded in an event, not one counted from old messages · old threads are never moved by themselves
- 2026-12-31 · "Went silent" is never typed in twice: `lostKindOf()` reads the reason code · rejected: a new phase
- 2026-12-31 · a follow-up's prompt leaves out the guide's messages and rates, and the guide's price is not selected at all · stricter than asking the model not to use it
- 2026-12-31 · an offer counts as the client's only when it was sent after its last change, or a payment link is active · the panel's offer keeps the status `draft` after sending · rejected: trusting the status
- 2026-12-31 · the server checks the asked step again and refuses one that no longer fits; an old site refuses the unknown field and the panel says the site is behind · the two deploy separately
- 2026-12-31 · the cron runs at 05:10 UTC, ten minutes after `postponed-return` · an inquiry that comes back that morning is read in its new phase
- 2027-01-01 · the two counters are `clientDays` and `ourDays` on the due follow-up, worked out in `standingOf()` beside the rule and not read by it · the list and the card cannot differ, and no day of the table moves · rejected: giving `silence.client` a new meaning, because other rows show it too (round 2 asked for exactly that, see the next line)
- 2027-01-01 (round 2) · `silence` carries `client` and `ours`, worked out once in `standingOf()`, and a due follow-up copies the same two values · a row cannot jump to another number on the day its follow-up falls due · rejected: a second calculation for rows without one

## Notatki z realizacji
- 2026-12-31, tj: Waiting guide where the client owes the answer (we asked them something) gets the follow-ups of Collecting info, days 2, 5 and 10, and moves to Went silent on day 14. This narrows "Waiting guide has no client follow-ups": that holds when the client waits for us.
- 2026-12-31, tj: when we wrote last but promised to come back, the inquiry is in "Dziś" and in "Waiting for us" at once, until we write to the client.
- 2026-12-31, tj: the client wrote last and we asked a guide without answering the client: the inquiry stays in "Dziś" and in "Waiting for us" until we write to the client.
- 2027-01-01, tj (review, round 1): a due follow-up shows two counters. The more important one is how long the client has been silent, counted from the client's own last message. The time since our last message stays visible too, as the secondary one.
- 2027-01-01, tj (review, round 1): tj reads the first real AI drafts in the panel after the deploy, on real inquiries, before clicking Send. No AI key is needed in this environment.
- 2027-01-01, tj (review, round 2): the two counters on due follow-ups stay as they are. A row without a due follow-up shows both numbers too: how long the client has been silent, counted from the client's own last message, and how long ago our last message went out.
- 2027-01-01, PR #366: accepted by tj after the preview. The criteria are proven by the tests and red proofs in the PR description, the production read and green CI; the first real AI drafts are read by tj after the deploy.
