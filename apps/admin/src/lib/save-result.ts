/**
 * What a save on the guide card answers. `clash`: the same price is confirmed already, the person has
 * to choose; `stale`: someone else decided first; `refused`: anything else. Nothing was saved then.
 */
export type SaveResult = { ok: true } | { ok: false; reason: 'clash' | 'stale' | 'refused'; message: string }

/** New trip dates (FA-A.38). `ask`: a guide is assigned, so ask about notifying; `reason`: why that cannot be done, or null. */
export type DatesResult = SaveResult | { ok: true; ask: { reason: string | null } }

export const STALE = 'Someone else decided about this first. The current state is shown.'
