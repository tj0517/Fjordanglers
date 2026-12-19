/**
 * What a save on the guide card answers. `clash`: the same price is confirmed already, the person has
 * to choose; `stale`: someone else decided first; `refused`: anything else. Nothing was saved then.
 */
export type SaveResult = { ok: true } | { ok: false; reason: 'clash' | 'stale' | 'refused'; message: string }

export const STALE = 'Someone else decided about this first. The current state is shown.'
