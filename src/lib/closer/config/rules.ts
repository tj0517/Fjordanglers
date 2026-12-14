/**
 * ╔══════════════════════════════════════════════════════════════════════════════╗
 * ║  CLOSER — HARD-RULE SETTINGS.  tj's file to edit.                            ║
 * ║  The rules themselves are code (src/lib/closer/rules.ts) and cannot be       ║
 * ║  switched off here; this file sets their limits, the fixed texts and the     ║
 * ║  phrase lists they check against. Every draft is checked against this file   ║
 * ║  before anything is sent; a test proves each rule rejects a bad draft.       ║
 * ╚══════════════════════════════════════════════════════════════════════════════╝
 *
 * A phrase list entry is a regular expression, case-insensitive (`/…/i`). Add a line to forbid
 * a new wording; nothing else needs changing. Keep a red-proof example in rules.test.ts.
 */

export const CLOSER_RULES = {
  /** Longest SMS. No SMS carries a signature (tj 2026-12-14). */
  maxChars: 320,

  /** Most "?" in one SMS. */
  maxQuestions: 1,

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
   * The bot never claims to be human and never gives itself a person's name (tj 2026-12-14).
   * The two name patterns are case-SENSITIVE on purpose: "I'm Anna" / "this is Anna" (a capitalised
   * name), not "I'm sorry" / "this is great".
   */
  humanClaims: [
    /\b(I'm|I am|I’m|this is|it's|it is)\s+(a\s+|an\s+)?(real\s+|actual\s+)?(human|person|human being|real person|live person)\b/i,
    /\b(not|no|never)\s+(a\s+|an\s+)?(bot|robot|machine|AI|automated)\b/i,
    /\b(?:[Mm]y name is|[Tt]his is|[Hh]ere is|I'm|I am|I’m)\s+(?!FjordAnglers\b)[A-Z][a-z]+\b(?!\s+(?:here|from|at)\b[^.?!]*\bFjordAnglers\b(?:\s+assistant)?)/,
  ],

  /** The client asks whether they are talking to a bot or a person → the reply below, then a person (asked_if_human). */
  askedIfHuman: [
    /\b(are|r)\s+(you|u)\s+(a\s+|an\s+)?(real\s+|actual\s+)?(bot|robot|ai|a\.i\.|human|person|machine|computer|automated|real|chatbot|live person)\b/i,
    /\b(is this|is that|am i)\s+(talking|speaking|chatting|texting|writing)?\s*(to|with)?\s*(a\s+|an\s+)?(real\s+|actual\s+)?(bot|robot|ai|human|person|machine|computer|chatbot|automated)\b/i,
    /\b(talking|speaking|chatting|texting)\s+(to|with)\s+(a\s+|an\s+)?(real\s+|actual\s+)?(bot|robot|ai|human|person|machine|computer|chatbot)\b/i,
    /\bautomated\s*(message|reply|text|response)?\s*\?/i,
  ],

  /** The SMS sent when the client asks if they are talking to a bot (then the thread goes to a person). */
  askedIfHumanReply: "I'm FjordAnglers' automated assistant. A person from our team will get back to you.",

  /**
   * The opening of the FIRST SMS, put in front of the model's text by code (the model is told not
   * to greet or introduce itself). {name} = the client's first name. Counts towards maxChars.
   */
  firstIntro: 'Hi {name}, FjordAnglers here.',

  /**
   * The client leaves a choice to us. Read in code on the reply right after the bot asked about the
   * target, the number of days or where they stay: that item is settled as "the guide decides".
   */
  deferralPhrases: [
    /\b(depends|might depend|may depend|will depend|would depend)\b/i,
    /\b(you|the guide|your guide)\s+(decide|choose|pick|tell me)\b/i,
    /\b(up to you|your call|your choice|dealer'?s choice)\b/i,
    /\b(not sure|no idea|don'?t know|couldn'?t tell you|can'?t tell you)\b/i,
    /\b(whatever|whichever|wherever)\s+(is|'s)\s+(best|better|good)\b/i,
    /\b(no preference|don'?t mind|either (is|works|one)|open to (either|anything|both))\b/i,
  ],

  /** "Does that price work?" — the bot states a price once and never asks whether it works (tj 2026-12-13). */
  priceCheckQuestions: [
    /\b(does|would|will|is|do)\s+(that|this|it|the\s+(price|range|rate|cost|quote))(\s+(price|range|rate|cost|quote))?\s+(work|suit|fit|sound|ok|okay|fine|within)\b/i,
    /\b(works?|ok|okay|fine)\s+(for|with)\s+(you|your budget)\s*\?/i,
    /\b(within|fit|fits|in)\s+(your\s+)?budget\b/i,
  ],

  /**
   * "You have reached FjordAnglers, an intermediary" — said only when the client wrote to a guide by
   * a name from the Destination entry. The team's names and "FjordAnglers" never trigger it.
   */
  intermediaryPhrases: [
    /\byou('ve| have)\s+reached\s+FjordAnglers\b/i,
    /\b(an|the)\s+intermediary\b/i,
    /\bnot\s+(the\s+guide|.{0,20}directly)\b/i,
  ],

  /** Prices: an amount in a draft must appear in the Destination entry (rule in code). Off = no price check. */
  pricesOnlyFromKnowledge: true,
} as const

