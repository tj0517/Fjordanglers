/**
 * Who is saving, and who hears about it (FA-A.30). Every write in this folder takes a `CmsWriter`
 * from the app's own server action, which has checked the caller FIRST (`requireAdmin()` in the old
 * panel, `requireStaff()` in the new one) — nothing here checks access.
 *
 * `changed` runs after the change is stored and audited: each app expires its caches its own way
 * (the site in place, the panel by telling the site). It must not throw — the save stands.
 *
 * Server only.
 */
import type { CmsChange } from '../shared/cms/change'

export type CmsWriter = { userId: string; changed: (change: CmsChange) => void | Promise<void> }

/** A shared write as an app's action exposes it: the same call without the writer. */
export type ActionOf<Write> = Write extends (by: CmsWriter, ...args: infer Args) => infer Result ? (...args: Args) => Result : never
/** The arguments of a shared write after the writer. */
export type ActionArgs<Write> = Write extends (by: CmsWriter, ...args: infer Args) => unknown ? Args : never
