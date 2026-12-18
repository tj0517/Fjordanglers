/**
 * /for-guides — the page for guides who want to work with FjordAnglers, and where its buttons go.
 *
 * TODO(tj): set both links. `PARTNER_CALL_URL` is the booking page for the 20-minute call,
 * `PARTNER_WHATSAPP_URL` a `https://wa.me/<number>?text=…` link. Until a value is an `https://` URL,
 * the button stays on the page and scrolls to the Join block (`#join`).
 */
export const FOR_GUIDES_HREF = '/for-guides'

export const PARTNER_LINKS = {
  PARTNER_CALL_URL: 'TODO',
  PARTNER_WHATSAPP_URL: 'TODO',
} as const

/** The section the buttons fall back to while a link is not set. */
export const JOIN_ANCHOR = '#join'

/** The link to use for a partner button: the configured URL once it is a real `https://` one, else `#join`. */
export function partnerHref(url: string): string {
  return /^https:\/\/\S+$/.test(url) ? url : JOIN_ANCHOR
}
