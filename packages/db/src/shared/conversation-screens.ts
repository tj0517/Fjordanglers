/**
 * Conversations from screenshots (FA-A.37): the limits and the shapes shared by the browser, the panel
 * and the site. Pure — no I/O.
 */

export const SCREENSHOTS_MAX = 10
export const SCREENSHOTS_TOO_MANY_TEXT = `You can add up to ${SCREENSHOTS_MAX} screenshots at once.`
export const SCREENSHOTS_UNREADABLE_TEXT = 'Could not read this screenshot.'
export const SCREENSHOTS_SEVERAL_CLIENTS_TEXT = 'These screenshots show more than one person. Add one conversation at a time.'
/** How the site tells the panel that this is the reason; every other failure has another status. */
export const SCREENSHOTS_SEVERAL_CLIENTS_STATUS = 422
/**
 * All pictures of one request together. Vercel refuses a body over 4.5 MB, twice on the way (browser →
 * panel → site); the rest is the form around the pictures.
 */
export const SCREENSHOTS_MAX_BYTES = 4_000_000
/** What the panel's server accepts for one action (next.config.ts); under Vercel's limit. */
export const SCREENSHOTS_BODY_LIMIT = 4_400_000
/** The longest edge the model reads without shrinking it itself. */
export const SCREENSHOT_MAX_EDGE = 2576

/** Where a conversation on a screenshot can come from. */
export const SCREEN_CHANNELS = ['whatsapp', 'instagram', 'sms'] as const
export type ScreenChannel = (typeof SCREEN_CHANNELS)[number]

export const MESSAGE_MAX_LENGTH = 10_000
/** Messages in one save; ten screenshots hold far fewer. */
export const MESSAGES_MAX = 300

/** One message as read from a screenshot. Times are Warsaw wall-clock times, as on our phones. */
export interface ScreenMessage {
  from: 'client' | 'us'
  text: string
  /** 'YYYY-MM-DD'; null when it cannot be worked out ("date unclear"). */
  day:  string | null
  /** 'HH:MM' */
  time: string
  /** The day was counted ("Yesterday", "Tuesday") or the time is not on the screenshot ("check date"). */
  check: boolean
  /** Cut at the edge of the screenshot ("cut off"). */
  cut:   boolean
}

/** One message as a person confirmed it. */
export type ConfirmedMessage = Pick<ScreenMessage, 'from' | 'text' | 'time' | 'cut' | 'check'> & { day: string }

export interface ScreenConversation {
  channel:  ScreenChannel | null
  contact:  { name: string | null; phone: string | null; email: string | null; instagram: string | null }
  trip:     { country: string | null; dates: string[]; people: number | null }
  messages: ScreenMessage[]
}

/** "@Anna.Example", "instagram.com/anna.example/" → "anna.example"; null when it is not an Instagram name. */
export function instagramName(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim().toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, '').replace(/^@/, '').replace(/[/?#].*$/, '')
  return /^[a-z0-9._]{1,30}$/.test(name) ? name : null
}

/** Where an inquiry came from: the words of the old panel's form, stored the same way (`Source: …`). */
export const INQUIRY_ORIGINS = ['instagram', 'whatsapp', 'email', 'phone', 'facebook', 'referral', 'other'] as const
export type InquiryOrigin = (typeof INQUIRY_ORIGINS)[number]
