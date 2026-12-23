/** A text for comparing names: without accents, lower case, single spaces ("Taupō " → "taupo"). */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
