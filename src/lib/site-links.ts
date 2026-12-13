/**
 * Links the whole site shares. A plain module on purpose: a constant exported from a `'use client'`
 * file (it lived in layout/nav) reaches a server component as a client reference, not as the string —
 * `Link` happened to cope, anything reading the string (`href.startsWith`) threw.
 */

/** Every "Plan your trip" on the site leads to the trip list (tj, 2026-11-17). */
export const PLAN_YOUR_TRIP_HREF = '/trips'
