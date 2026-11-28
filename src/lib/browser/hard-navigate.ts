/**
 * A full page load instead of a client-side route change. Used where the next URL carries a link token
 * (FA-M.14: /invite/<code> from the no-listing screen): the page we leave may have Google tags, the Pixel
 * or Clarity loaded, and a client-side change would show them the new URL. A fresh document on a
 * THIRD_PARTY_FREE_ROUTES path loads none of them.
 */
export function hardNavigate(path: string): void {
  window.location.assign(path)
}
