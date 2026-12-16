/**
 * FA-7.12 (tj review): whether a season calendar draws the "Where and when" month picker. The rule is
 * the renderer's (`where-when-section.tsx`): at least one month and at least one species with a photo —
 * a species without a photo is not drawn, and with no months or no drawn species there is no picker.
 * A calendar for which this is false is "empty": it would blank the picker of every page drawing it.
 */
export function calendarDrawsPicker(calendar: { months: unknown; species: unknown }): boolean {
  const months: unknown[] = Array.isArray(calendar.months) ? calendar.months : []
  const species: unknown[] = Array.isArray(calendar.species) ? calendar.species : []
  return months.length > 0 && species.some(sp => typeof sp === 'object' && sp !== null && 'photo' in sp && sp.photo != null)
}

export const EMPTY_CALENDAR_RULE = 'The month picker needs at least one month and one species with a photo.'
