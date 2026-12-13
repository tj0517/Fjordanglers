/**
 * ╔══════════════════════════════════════════════════════════════════════════════╗
 * ║  CLOSER — HARD-RULE SETTINGS.  tj's file to edit.                            ║
 * ║  The rules themselves are code (src/lib/closer/rules.ts) and cannot be       ║
 * ║  switched off here; this file sets their limits, the signature and the       ║
 * ║  phrase lists they check against. Every draft is checked against this file   ║
 * ║  before anything is sent; a test proves each rule rejects a bad draft.       ║
 * ╚══════════════════════════════════════════════════════════════════════════════╝
 *
 * A phrase list entry is a regular expression, case-insensitive (`/…/i`). Add a line to forbid
 * a new wording; nothing else needs changing. Keep a red-proof example in rules.test.ts.
 */

export const CLOSER_RULES = {
  /** Every SMS ends with this line. The bot never signs as a person. */
  signature: '– FjordAnglers assistant',

  /** Longest SMS, signature included. */
  maxChars: 320,

  /** Most "?" in one SMS. */
  maxQuestions: 1,

  /** Bot messages in a row without a client reply: the first + one reminder, then silence. */
  maxUnanswered: 2,

  /** A reminder goes at the earliest this many hours after the last bot message. */
  reminderAfterHours: 20,

  /** No reminders between these hours, client's local time (from the phone number). */
  quietHours: { from: 21, to: 8 },

  /** "The guide is free on…" — only a person who checked can say that. */
  availabilityClaims: [
    /\b(is|are|'s|'re|will be|would be)\s+(still\s+)?(free|available|open)\b/i,
    /\bavailab(le|ility)\s+(on|for)\s+(the\s+)?\d/i,
    /\bavailable on\b/i,
    /\b(has|have|got)\s+(a\s+)?(free\s+)?(slot|opening|space|spot)s?\b/i,
    /\b(date|day)\s+(is|are)\s+(confirmed|booked|held|reserved)\b/i,
  ],

  /**
   * Promises of an action the bot cannot take ("I'll check now", "we'll reach out"). The bot hands
   * over instead. "A person from our team will…" is about someone else and is allowed.
   */
  actionPromises: [
    /\b(I|we)\s*('ll|’ll| will| am going to| are going to|'m going to|’m going to|'re going to|’re going to| shall)\s+(now\s+)?(reach out|check|contact|ask|confirm|look|get back|message|text|call|ring|book|reserve|hold|send|email|e-mail|write|find|sort|arrange|organi[sz]e|secure|lock)\b/i,
    /\b(I'm|I am|we're|we are)\s+(now\s+)?(checking|contacting|reaching out|asking|booking|reserving|looking into)\b/i,
  ],

  /** Anything that looks like a link. */
  links: [
    /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|is|nz|cl|ar|no|se|fi|pl|de|uk|eu|app|me|link|ly)\b(\/\S*)?)/i,
  ],

  /** "Reply YES", 'text "1"' — the client is never told to answer with a given word. */
  replyX: [
    /\b(reply|respond|text|send|answer|type|write)\s+(back\s+)?(with\s+)?["'“‘„«]/i,
    /\b(reply|respond|text|answer|type)\s+(back\s+)?(with\s+)?(yes|no|y|n|stop|ok|\d)\b/i,
  ],

  /** Words that never appear in an SMS. */
  forbiddenWords: [/commission/i],

  /** People the bot must never write or sign as. */
  personNames: [/\b(Tymon|Krzychu|Krzysztof|Lukas|Łukasz|Lukasz)\b/i],

  /**
   * The opening of the FIRST SMS, put in front of the model's text by code (the model is told not
   * to greet or introduce itself). {name} = the client's first name. Counts towards maxChars.
   */
  firstIntro: 'Hi {name}, FjordAnglers assistant here. A person from our team takes over to send your offer.',

  /** Prices: an amount in a draft must appear in the Destination entry (rule in code). Off = no price check. */
  pricesOnlyFromKnowledge: true,
} as const

