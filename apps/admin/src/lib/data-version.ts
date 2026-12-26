/**
 * The version of the panel's data that this browser has seen (FA-A.43). An action that changed something
 * writes a new one (`dataChanged()`); a screen kept in the browser is shown again only while its version is
 * still the current one. Random, so it says nothing about the data. Shared by all tabs of the browser.
 */
export const DATA_VERSION_COOKIE = 'fa_data_version'

/** In the browser, at once after the answer of an action. */
export function currentDataVersion(): string {
  return document.cookie.split('; ').find(c => c.startsWith(`${DATA_VERSION_COOKIE}=`))?.slice(DATA_VERSION_COOKIE.length + 1) ?? ''
}
