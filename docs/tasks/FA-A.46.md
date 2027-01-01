---
id: FA-A.46
title: Inquiries fixes in the new panel — payment link, Ask guide, sent requests, SMS from my phone, calendar
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-admin
branch: feat/fa-a.46-inquiries-fixes
pr: https://github.com/tj0517/Fjordanglers/pull/364
depends_on: [FA-A.44]
blocked_by_questions: []
touches_db: false
touches_prod: false
estimate_h:
owner: tj
---

# FA-A.46 — Inquiries fixes: payment link, Ask guide, sent requests, SMS from my phone, calendar

## Kontekst — przeczytaj przed startem
- `CLAUDE.md`, `docs/03-conventions.md`, `docs/05-agent-operations.md` — rules, STOP gates, report format
- `docs/tasks/FA-A.22.md`, `FA-A.24.md`, `FA-A.25.md`, `FA-A.26.md`, `FA-A.27.md` — what tj approved earlier (FA-A.25 only for what must not change); where this file differs, this file wins
- `packages/core/src/offers/card-offer.ts`, `offers/price.ts`, `stripe/deposit-link.ts` — amounts and the payment link
- `packages/core/src/messages/card-reply.ts`, `messages/send.ts`, `channels/sms.ts` — the reply
- the old panel under `apps/web/src/app/admin/inquiries/` — the pattern for behaviour, not for code style

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Inquiries is the screen tj works in all day. In a request he decides the prices and the text of the payment link before it is created, sees a guide's calendar when he asks them, sees that a request went out, and can send an SMS from his own phone while Twilio is blocked. In the list, the calendar from the old panel is back.

## Jak to ma wyglądać
From tj's remarks on 2026-12-30. The present layout of the card and of Conversation stays. Interface texts in English. Existing components are reused.

**1. Creating the payment link**
- "Create Link" first opens a step to check and confirm; no link exists before it is confirmed. It shows, filled in and editable: "To the guide", "Deposit", "Client price", "Product name" and "Description", and then a button that creates the link.
- The amounts start from the offer's amounts. Any of them can be changed and the remaining one is computed at once: changing the deposit or the guide's amount moves the client price; changing the client price moves the deposit. The guide's amount never changes unless it is typed. Rounding, like 1,000 instead of 987, has to be easy.
- Product name: the name of the trip and the day or days, for example "Trout fishing in Southland — 10–12 Feb 2027". Without dates, the name alone.
- Description, as in the old panel: "FjordAnglers booking & curation fee. The trip balance is paid directly to your guide after arrival."
- With an active link the same step can be opened again. Changing only the text keeps the same link address. Changing the amount switches the old link off and creates a new one; the screen says so before it is confirmed.
- Amounts set by hand survive a later "Edit" of the offer, unless something that decides the price there is changed (guide, price-list item, anglers, days, a typed price).
- After payment everything is read-only, as now.

**2. Ask guide**
- A styled dropdown instead of the raw system one, with a search by name, keeping the present groups and order.
- Once a guide is chosen, their calendar is on the right (under the form on a phone): it opens on the month of the first requested date, can be paged by month, and marks requested dates, days blocked by the guide, days busy in their connected calendar, and conflicts, as in the old panel.
- When a guide has no connected calendar and no blocked days, it says so plainly instead of showing an empty month that looks like "free".

**3. The request was sent**
- After sending, and still after a reload, the card shows that the request went out: to whom, when, and its state (waiting, available, declined, other dates, withdrawn). It is visible in the Guide section, and the latest one also in the card's header.
- With "WhatsApp link" it must not claim that the message was sent: the request is created and tj sends it from his phone.

**4. SMS from my phone**
- In Reply there is a third way to send: "SMS from my phone", available whenever the client has a phone number, in any country, whatever the state of Twilio. The two present ways stay.
- "Generate draft" works for it, as a short SMS.
- One click saves the message in the conversation as sent by us and opens Messages with the number and text filled in; send is pressed there. Below stays a link to open Messages again.
- If it could not be saved, the text stays in the box and Messages does not open. The history says that it was sent by hand from a phone.
- Files cannot go this way; the screen says so, as for SMS now.

**5. Calendar in Inquiries**
- A "Calendar" tab beside the present ones, working like the calendar in the old panel: a month grid with arrows, a dot per inquiry on each date the client asked for, coloured by phase, a legend; a click on a day shows that day's inquiries (name, phase, trip, all their dates, number of anglers) and highlights the other dates of the same inquiries; a click on one opens its card in the new panel.
- Search, phase, country and Unread narrow it too. Going back from a card returns to the calendar. It works on a phone.

**6. "Edit" of an offer says when it keeps amounts the price list no longer gives** (added by tj, 2026-12-30)
- When an edit would keep amounts that differ from the price list, the form says that they are kept and what the list gives now, or that the list no longer has this item for the trip. A notice only: which amounts are saved does not change.

**7. The globe on the home page shows every country with a page** (added by tj, 2026-12-30)
- tj put this in this PR on purpose, although it is not about Inquiries and the rule is one task per PR.
- Norway, Sweden, Finland and Iceland are on the globe also without an active offer: name and "See trips", no count, no price, no pins. Their names do not lie on each other and each opens its own page. Denmark has no page and is not added. Trip cards, country tiles and /trips stay.

**8. Trip cards show a photo** (added by tj, 2026-12-30)
- An offer without a photo of its own shows the first photo of its visible page on every card: home, hub, blog articles, "More trips", /trips with its map, guide profile. An offer with its own photo keeps it. Cards typed by hand in the panel, prices, species, the old columns and production data stay as they are.

## Zakres
- [x] Read the current state of everything above in code.
- [x] The confirm step of the link: amounts and text checked on the server, amounts saved through `offer_card_save` with its events, then the link created by the site. A stale offer is refused as now.
- [x] Ask guide: dropdown and calendar; the calendar is read on the server for the chosen guide only.
- [x] The trace of sent requests, from the event log the card already reads.
- [x] SMS from my phone: one path on the site through @fa/core, with `message.sent` marked as sent by hand; a double click saves one message.
- [x] Calendar tab.
- [x] Update the header comments and task notes that say amounts never come from the caller; remove what this replaces.
- [x] The notice on "Edit"; the globe with every country that has a page.
- [x] The photo of an offer's page on its cards, decided once in `packages/db` (`withOfferCards`).

## Gotowe, gdy
- [x] Tests of amounts: each of the three fields changed, rounding, zero, a negative deposit, the client price not above the guide's amount; the three always add up to the cent. Red proof: the server refuses amounts that leave no deposit, and a caller who is not staff.
- [x] Test: no Stripe call before the confirmation; the created product has exactly the name and description from the form; a change of text alone keeps the link address and updates the product; a change of amount switches the old link off first, and if that fails nothing is saved.
- [x] Test: hand-set amounts survive an edit of the dates and are computed again after a change of the days.
- [x] Browser test: choosing a guide shows their calendar with a conflict on a requested date; a guide without any calendar shows the plain sentence; the dropdown works by keyboard.
- [x] Browser test: after Ask guide and a reload, the card shows who was asked and when, in the Guide section and in the header.
- [x] Tests of SMS from my phone: without Twilio and with a number that is not +1 it is saved as sent and no provider is called; a double click gives one message; without a phone number it is not offered; the text with special characters and line breaks arrives whole in the `sms:` address. Red proof: a guide, an angler and an anonymous caller get nothing.
- [x] "Dziś", "Waiting for us", the phases and the follow-up thresholds give the same result as before: their existing tests pass unchanged.
- [x] Browser test: the calendar shows an inquiry on each of its requested dates, filters narrow it, a click leads to the card and back returns to the calendar.
- [x] E-mail and Twilio replies, drafts and the existing tests work as before.
- [x] Screenshots at 1440 px and 390 px of each changed screen, with data, empty and with an error; nothing runs past the edge.
- [x] Commands under Verification and CI are green.
- [x] Tests of the notice: the price corrected after the save → both amounts; the same amounts → no notice; the item withdrawn → its own sentence, and the dates can still be saved.
- [x] Test: a country without offers is on the globe (red with the old condition); the names never overlap, however the globe is turned. Screenshots at 1440 and 390 px with each of the three countries selected.
- [x] Tests in every read that feeds a card, each red on a broken version: no own photo → the page's first; own hero or gallery → own; page hidden or without photos → none, no error; failed read → the cards are still there and it is logged; the read stands outside the other caches, with both tags.
- [x] Screenshots of the cards on the home page and under an article, 1440 and 390 px, before and after.
- [x] tj confirms "SMS from my phone" on a real Mac and iPhone: Messages opens with the number and the whole text. A condition for the merge.

## Poza zakresem
- Other screens of the new panel, the menu and Numbers.
- Changing the old panel beyond what shared code requires; removing it.
- The history of notifications to a guide and e-mail to guides: a separate idea, not approved yet.
- Turning Twilio on, WhatsApp from the panel.
- Everything about when an inquiry comes back and where it goes: "Dziś", "Waiting for us", the next-step text, follow-ups with their days and texts, moves between phases, a group for clients who went silent. A separate task; not changed and not prepared for here.
- Changing the 20% / 10% rule or prices on the website.
- Rewriting old AI summaries on production.

Jeśli coś z tej listy blokuje postęp, zatrzymaj się i zapytaj.

## Bramki STOP
- Podgląd na żywo przed prośbą o review: an offer before its link is created, Ask guide with a guide who has a calendar, Reply with "SMS from my phone", the Calendar tab.
- Schema change: none expected; if one is needed, stop and say why.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
pnpm knip
pnpm --filter @fa/admin test:e2e
```

## Decyzje techniczne
- 2026-12-30 · The confirm step sends one request to the site, which saves the amounts and then makes the link · one place holds the Stripe key and the order "old link off → save → new link" · rejected: the panel saves, then asks for the link (two half-done states).
- 2026-12-30 · The request names the state of the offer the person saw (`CardOffer.stamp`), not only its id · an edit keeps the id, so the id alone would let a link go out for dates nobody checked · rejected: the id only.
- 2026-12-30 · The new part of the request is optional on the site; a site still on the old version refuses the shape before doing anything, and the panel says so · panel and site deploy separately · rejected: a second route.
- 2026-12-30 · Hand-set amounts are recognised by differing from what the price list gives for the saved trip · no new column, so no migration · rejected: a "set by hand" flag in the database.
- 2026-12-30 · Only the deposit decides whether a link is replaced; the client price and the guide's amount moving together keep it · the link charges the deposit alone · rejected: replacing on any change.
- 2026-12-30 · The calendar of a guide is read by one server action when the guide is chosen, with how fresh their connected calendar is · forty calendars on every card would be slow, and an old reading must not look like "free" · rejected: reading them with the page.
- 2026-12-30 · A guide whose calendar was disconnected and who blocked no days gets the plain sentence too · an empty month would read as "free" · rejected: an empty month with a warning.
- 2026-12-30 · The state of a sent request comes from the event log the card already reads · no second source to disagree with the history · rejected: a new read of the requests.
- 2026-12-30 · The text of a kept link is updated by the link code itself, when asked · the old panel's answer stays exactly as it was · rejected: a flag in the answer.
- 2026-12-30 · "SMS from my phone" is the channel `sms` with a `by_hand` mark in `message.sent`; no new channel · the database, the thread and the counts know SMS already · rejected: a channel `phone` (a migration).
- 2026-12-30 · A click after a lost answer returns the message already saved by hand instead of refusing · otherwise the text would stand as sent with no way to open Messages · rejected: "sent already", as for Twilio.
- 2026-12-30 · The `sms:` address has the text after "&" on iPhone and Mac and after "?" on Android · no current Apple document describes it; this is the form most often reported to work, and the standard for Android · to be clicked on a real Mac and iPhone at the preview.
- 2026-12-30 · In the history a WhatsApp request reads "Request created for …" · it was called "sent" there too, though the person sends it · rejected: changing only the new trace.
- 2026-12-30 · The calendar uses the rows the list already holds, with the requested dates and the trip's name added · no second read, and the filters are the same ones · rejected: a page of its own.
- 2026-12-30 · The open day stands in the address of the calendar and of the card · the way back opens the same day and month · rejected: keeping it only in the browser's memory.
- 2026-12-30 · The notice follows a corrected price to its present version · the price list keeps every correction as a new entry, so the offer's own entry is always the old one · rejected: comparing with the offer's entry only (it would always say "no longer there").
- 2026-12-30 · The offer's own price-list item stays in the dropdown after it was withdrawn or corrected, "as saved in this offer" · without it the browser refused to save even a change of dates · rejected: the notice alone.
- 2026-12-30 · A country's name on the globe that would lie on another moves up or down just enough; the selected country's name stays · works at every angle and size · rejected: fixed offsets for the three countries, hiding names.
- 2026-12-30 · The photo is read from the offer's page of either kind, the one under a hub first · on production all 10 pages are of kind `experience`, which `getOfferAddresses` leaves out · rejected: the same filter as for addresses (it would find no photo).
- 2026-12-30 · The photo is put in `hero_image_url` of the row a card gets, in one function with the address · no component changes, and the structured data of the hub and /trips gets the same picture · rejected: a new field that every card would have to know.
- 2026-12-30 · The related offers (articles, "More trips") now read the gallery too, under a new cache key · an offer with a gallery and no hero has a photo of its own, but its card there was navy.

## Notatki z realizacji
- 2026-12-30, tj: an inquiry without a trip page gets the product name "Guided fishing trip in <country> — <dates>"; without a country "Guided fishing trip — <dates>".
- 2026-12-30, tj: "SMS from my phone" is off, with the reason shown, for a number saved without "+"; such a number has to be corrected first. This narrows "available whenever the client has a phone number".
- 2026-12-30, tj: rounding is typing over the amount: clicking a field selects all of it, "1000" and "1,000" both work; no round buttons.
- 2026-12-30, tj: a request nobody answered shows "no answer, link expired" once its 7-day link is dead; no reminder and no phase move.
- 2026-12-30, tj: accepted with follow-ups: points 6 and 7, then the PR. Correcting a client's phone number and the memory of the panel's dev server stay out of this round.
- 2026-12-30, tj: the notice on "Edit" and the globe accepted as they are, with the label positions on a phone. Point 8 added to the same PR.
- 2026-12-31, tj: accepted and closed. SMS from my phone confirmed on a real Mac and iPhone. Status changed in the FA-A.47 PR.
