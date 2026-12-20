/** Small formatters shared by the e-mail templates (FA-7.19). */

/** One line of at most `max` characters: line breaks and runs of spaces become one space. A subject must never carry a line break. */
export function oneLine(text: string, max = 200): string {
  return [...text.replace(/\s+/g, ' ').trim()].slice(0, max).join('')
}

/** "1 angler", "2 anglers". */
export function anglersLabel(partySize: number): string {
  return `${partySize} ${partySize === 1 ? 'angler' : 'anglers'}`
}

/** An amount in euro as the mails print it: €300.00. */
export function eur(amount: number): string {
  return `€${amount.toFixed(2)}`
}
