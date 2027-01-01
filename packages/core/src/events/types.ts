/**
 * Event type catalogue for `inquiry_events`.
 *
 * The canonical list is `docs/REBUILD_PLAN.md` Appendix C. Adding a type means adding
 * it there and here in the same PR (docs/01-architecture.md §3).
 *
 * Every event carries `channel` (where it happened) and `source` (how it reached the
 * table). An event is always a side effect of an action in the app — never a separate
 * "log it afterwards" step.
 */

// ─── Actor, channel, source ───────────────────────────────────────────────────

/** Who caused it. `actor_id` is the admin uid or the guide id; null for system/agent. */
export const ACTOR_KINDS = ['admin', 'guide', 'system', 'agent', 'angler'] as const
export type ActorKind = typeof ACTOR_KINDS[number]

/** Where it happened. Null for events with no channel of their own. */
export const EVENT_CHANNELS = ['email', 'whatsapp', 'instagram', 'stripe', 'app', 'sms'] as const
export type EventChannel = typeof EVENT_CHANNELS[number]

/**
 * How the row got here. Metrics must be able to tell an event the app produced from
 * one a backfill guessed, so this is never optional. `import`: a real message with its real time, copied
 * from a screenshot by a person (FA-A.37).
 */
export const EVENT_SOURCES = ['app', 'webhook', 'cron', 'backfill', 'import'] as const
export type EventSource = typeof EVENT_SOURCES[number]

// ─── Types emitted from stage 1 ───────────────────────────────────────────────

const EMITTED_EVENT_TYPES = [
  'inquiry.created',          // core.inquiries.create
  'inquiry.qualified_set',    // classification + correction (FA-1.04)
  'message.sent',             // sending from the thread (FA-1.12); payload by_hand: an SMS a person sends from their own phone (FA-A.46)
  'message.received',         // webhooks + matching from unmatched_messages (FA-1.12); source import: from a screenshot (FA-A.37), payload: added_by
  'conversation.added',       // a person adds messages from screenshots (FA-A.37, add_conversation_messages / create_inquiry_from_panel, same transaction); payload: channel, messages (how many)
  'inquiry.contact_added',    // a person adds an e-mail to an inquiry without one (FA-A.37, set_inquiry_email, same transaction); payload: field ('email'), never the address
  'guide.contacted',          // first outbound message to a guide on this inquiry (FA-1.12)
  'guide.offer_received',     // admin marks an inbound guide message as "this is the offer" (FA-1.12)
  'offer.presented',          // outbound message to the angler marked "presents an offer" (FA-1.12)
  'offer.accepted',           // admin marks the angler's answer (FA-1.12)
  'offer.declined',           // as above; leads to inquiry.lost (FA-1.12)
  'offer.updated',            // admin edits the offer's options in place (FA-1.74); payload: offer_id, before, after
  'offer.reverted',           // admin steps the offer back (FA-1.76): accepted→presented, presented→draft, declined→draft; payload: offer_id, from, to (+ option_id, link_id, deposit_cleared)
  'offer.superseded',         // admin replaces a declined offer with a new one (FA-1.76); payload: offer_id, superseded_by
  'offer.drafted',            // a person drafts the offer on the new inquiry card (FA-A.26, offer_card_save); payload: offer_id, guide_id, location, option
                              // (offer.updated / offer.superseded / deposit.amount_set / offer.accepted are written by the same functions, in the same transaction)
  'offer.custom_set',         // a person marks or unmarks that the client has a custom offer (FA-A.35, client_offer_mark, same transaction); payload: value (boolean)
  'offer.file_added',         // the client's offer file was uploaded and there was no current one (FA-A.35, client_offer_file_add, same transaction); payload: file_id
  'offer.file_replaced',      // a new version took the place of the current file, which stays in the history (as above); payload: file_id, previous_file_id
  'offer.file_removed',       // the current file was withdrawn, it stays in the history (FA-A.35, client_offer_file_withdraw, same transaction); payload: file_id
                              // + publication_id when the guide had a published version, which ends with it (FA-A.36);
                              // + request_id when an offer that was ready goes back to be prepared (FA-A.42)
  'offer.read_started',       // AI starts reading the current offer file, after an upload or on "Try again" (FA-A.36, client_offer_read_start, same transaction); payload: file_id
  'offer.file_read',          // the reading ended (FA-A.36, client_offer_read_finish, same transaction); actor agent; payload: file_id, state (done|failed|no_text), fields_read (how many)
  'offer.field_picked',       // a person picks one of several options in the file (FA-A.36, client_offer_field_pick, same transaction); payload: file_id, field
  'offer.field_typed',        // a person corrects or types a field (FA-A.36, client_offer_field_type, same transaction); payload: file_id, field (its name, never its text)
  'offer.field_ticked',       // a person ticks a field as checked, or takes that back (FA-A.36, client_offer_field_tick, same transaction); payload: file_id, field, value (boolean)
  'offer.published',          // "Confirm": the ticked fields become the guide's version (FA-A.36, client_offer_publish, same transaction); payload: file_id, publication_id, fields (names)
  'offer.requested',          // "Accept and ask": a person orders the client's offer from someone of the team (FA-A.42, offer_request_add, same transaction); payload: request_id, assignee_id, deadline, marked (true when it also turned the marker on)
  'offer.request_deadline_changed', // the deadline of an order was moved (FA-A.42, offer_request_deadline, same transaction); payload: request_id, from, to ('YYYY-MM-DD')
  'offer.request_withdrawn',  // an order was withdrawn, the files stay (FA-A.42, offer_request_withdraw, same transaction); payload: request_id
  'offer.request_ready',      // "Offer ready": the file waits to be sent (FA-A.42, offer_request_ready, same transaction); payload: request_id, file_id
  'offer.request_sent',       // the ordered offer went to the client (FA-A.42, offer_request_sent_with / offer_request_mark_sent, same transaction); payload: request_id, by_hand, + message_id, file_id when a reply carried it
  'offer.request_emailed',    // the e-mail to the person who prepares the offer went out or not (FA-A.42, offer_request_email_done, same transaction); actor system; payload: request_id, sent (boolean). No address
  'offer.request_email_retried', // "Send again" after that e-mail failed (FA-A.42, offer_request_email_again, same transaction); payload: request_id
  'payment.link_switched_off', // the active link was switched off in Stripe and taken off the inquiry without a new amount being saved (FA-A.26); payload: link_id, reason
  'payment.link_sent',        // Stripe Payment Link generated from the app (FA-1.12); payload: amount_cents, currency, link_id (+ product_id, name, description from FA-1.77)
  'payment.link_details_updated', // admin renames the active link's Stripe product, URL unchanged (FA-1.77); payload: link_id, product_id, before, after
  'payment.received',         // checkout.session.completed webhook; UnmatchedLinker as fallback
  'payment.refunded',         // a refund of the deposit (FA-A.40, same transaction): made in Stripe (record_stripe_refund, actor system) or marked by the owner (mark_refund);
                              // payload: refund_id, amount_cents, currency, refunded_on ('YYYY-MM-DD'), stripe_refund_id when made in Stripe; phase unchanged
  'payment.refund_taken_back', // the owner takes back a refund marked by mistake (FA-A.40, take_back_refund, same transaction); payload: refund_id, amount_cents, currency, refunded_on
  'payment.refund_failed',    // Stripe reports that a refund did not go through, so it does not count (FA-A.40, record_stripe_refund, same transaction); payload as payment.refunded
  'payment.refund_refused',   // the database refused a Stripe refund that does not fit the deposit (FA-A.40), once per refund: more than what is left, another currency, before the payment;
                              // payload: stripe_refund_id, stripe_session_id, amount_cents, currency, refunded_at, reason. Open until deposit_refunds has that stripe_refund_id
  'guide.notified_paid',      // message to the guide marked "told about the deposit" (FA-1.12)
  'contacts.exchanged',       // contacts sent to both sides (FA-1.12); sets the handover tick, phase unchanged (FA-A.20)
  'status.changed',           // transition(); payload: reason, facts (FunnelFacts), evidence_message_id when the AI did it (FA-A.21), postponed_until when to_status = postponed (FA-A.20),
                              // last_follow_up_on ('YYYY-MM-DD') when the client went silent (to_status = lost, client_silent; FA-A.47)
  'inquiry.client_wrote_while_postponed', // the "client wrote" mark was set (FA-A.20, applyAnglerMessage); actor system, phase unchanged
  'inquiry.return_date_changed', // a person changes the date of a postponed inquiry in place (FA-A.23, changeReturnDate); payload: from, to ('YYYY-MM-DD'); phase unchanged
  'inquiry.lost',             // transition('lost') with a lost_reason_code
  'inquiry.follow_up_skipped', // "No follow-up" for a client who went silent (FA-A.47, skipLastFollowUp); a person decided not to send the last one; phase unchanged, no payload
  'message.follow_up_set',    // which follow-up a message was that we sent outside the panel and the database stored (a copy from our mailbox, screenshots; FA-A.47,
                              // noteFollowUp); message_id = that message; payload: follow_up (1 | 2 | 3 | 'last' | 0). A message sent from the panel has it in message.sent
  'trip.completed',           // trip finished
  'trip.dates_confirmed',     // a person confirms the trip dates on "Opieka" (FA-A.29, care_confirm_dates, same transaction); payload: trip_start, trip_end ('YYYY-MM-DD')
  'trip.care_contact_done',   // a person ticks a care contact on "Opieka" (FA-A.29, care_mark_done, same transaction); payload: contact (cared|before_30|before_7|after_trip); phase unchanged
  'trip.dates_changed',       // a person changes confirmed trip dates (FA-A.38, care_change_dates, same transaction); payload: from_start, from_end, trip_start, trip_end; a Completed trip with days ahead also gets status.changed completed → paid
  'trip.no_dates_allowed',    // a person allows showing a paid client to the guide without dates (FA-A.34, allow_no_dates, same transaction); payload: reason ('voucher')
  'guide.assigned',           // a person assigns or changes the guide of a paid trip on the card (FA-A.34, assign_guide, same transaction); nothing is sent; payload: guide_id, previous_guide_id
  'guide.amount_set',         // a person confirms what the guide will receive (FA-A.34, set_guide_amount, same transaction); payload: guide_id, amount_cents, currency, lines ([{name, cents}])
  'agent.auto_send_decided',  // hybrid auto-send decision: score, send, reasons (FA-1.27)
  'deposit.amount_set',       // admin sets deposit amount (FA-1.28); payload: amount_cents, currency, eur_rate, eur_rate_at
  'inquiry.history_corrected', // admin corrects a past fact by hand (FA-1.38, correctReceivedDate); payload: field, from, to
  'review.requested',         // a link to our own review form was made (FA-1.59); payload: experience_id; not emitted since FA-A.38, stays for the history
  'review.link_sent',         // the ready message after a trip went out with the link to our Trustpilot profile (FA-A.38, after_trip_message_sent); message_id = that message
  'review.submitted',         // angler submits the review (FA-1.59); payload: publish_consent
  'incident.opened',          // a person writes down a problem on a trip (FA-A.38, incident_open, same transaction); payload: incident_id, guide_id, never the text
  'incident.resolved',        // how it ended was written down (FA-A.38, incident_resolve, same transaction); payload as incident.opened
  'inquiry.brief_updated',    // admin saves the Trip Brief on the inquiry card (FA-M.07, saveTripDetails); payload: fields (names of the changed fields, never their text)
  // Guide requests (FA-M.03) — written by the DB functions in 20261117000000_add_guide_requests.sql,
  // in the same transaction as the change (tj D3 a). No token or link in any payload; the guide's
  // note never leaves guide_requests (only has_note).
  'guide.request_sent',       // create_guide_request; actor admin, channel = request channel; payload: request_id, guide_id, channel, expires_at,
                              // trip_country_set (FA-M.05 D4: the guide's country written to an inquiry that had none; null otherwise)
  'guide.request_opened',     // first opening of the link only; actor guide, channel app; payload: request_id, guide_id
  'guide.request_answered',   // actor guide, channel app; payload: request_id, guide_id, answer (accepted|declined|other_dates), alt_dates, has_note.
                              // Variant WITHOUT request_id (allowed): dashboard answer to an assignment from before FA-M.03 (no request record; tj D2 b) — payload: guide_id, answer, alt_dates ([]), has_note
                              // Variant ON BEHALF (FA-M.05 D1 b, accept_guide_request_on_behalf): actor ADMIN, answer accepted, payload.on_behalf_of_guide = true.
                              // Metric rule (tj 2026-11-23): a guide response time counts only actor_kind = 'guide' answers.
  'guide.request_withdrawn',  // withdraw_guide_request (FA-M.05 calls it); actor admin, channel app; payload: request_id, guide_id, was_answered,
                              // detached (FA-M.05 D2: withdrawing the latest request detached its guide from the inquiry)
  'guide.unassigned',         // unassign_guide_without_request (FA-M.05 D3): guide attached without an open request detached; actor admin, channel app; payload: guide_id
  'guide.request_push_sent',  // web push after a request was sent (FA-M.12, notifyGuideOfNewRequest, after the response); actor system, channel app;
                              // only when a push was attempted (keys set, >= 1 subscription — tj D3 A); payload: request_id, guide_id, sent, failed (incl. gone), removed. No token, link or endpoint
  'guide.offer_push_sent',    // "Notify guide" on the card: a person told the guide that the offer is ready (FA-M.24, notifyGuide), after at least one device was
                              // reached; actor admin, channel app; payload: guide_id, assignment_no (which assignment of a guide it was), sent, failed (incl. gone), removed.
                              // No text, name, address or endpoint
  'guide.dates_push_sent',    // "Notify" after "Change dates" (FA-A.38, notifyGuide): a person told the guide the new dates; the rest as guide.offer_push_sent, the payload too
  'guide.request_reminded',   // record_guide_request_reminder (FA-M.06): the admin sent the one manual WhatsApp reminder from tj's phone (FA sends nothing);
                              // actor admin, channel whatsapp; payload: request_id, guide_id. No token, link, phone number or message text
] as const

// ─── Reserved — no emitter yet ────────────────────────────────────────────────
//
// Listed so the catalogue is one list, not two. The stage comments say where the
// emitter is planned in REBUILD_PLAN.md §8; they are a plan, not a promise.

const RESERVED_EVENT_TYPES = [
  'agent.round_completed',   // stage 1 — FA-1.14 (agent in the thread)
  'offer.viewed',            // stage 1 — FA-1.12 (offers table)
  'inquiry.brief_completed', // stage 4 — brief replaces inquiry_trip_details
  'guide.accepted',          // not emitted — FA-M.03 D1 (a): guide.request_answered carries the answer
  'guide.declined',          // not emitted — FA-M.03 D1 (a): guide.request_answered carries the answer
] as const

export const EVENT_TYPES = [...EMITTED_EVENT_TYPES, ...RESERVED_EVENT_TYPES] as const

export type EventType = typeof EVENT_TYPES[number]

const EVENT_TYPE_SET: ReadonlySet<string> = new Set<string>(EVENT_TYPES)

export function isEventType(value: string): value is EventType {
  return EVENT_TYPE_SET.has(value)
}

/**
 * A "manual touch" (metric M11): an admin doing one of these by hand on an inquiry.
 * Reads and page views are not touches.
 */
export const MANUAL_TOUCH_EVENT_TYPES: readonly EventType[] = [
  'message.sent',
  'status.changed',
  'payment.link_sent',
  'contacts.exchanged',
  'offer.updated',            // tj D-B 2026-10-27 — REBUILD_PLAN M11 "edycja oferty"
]
