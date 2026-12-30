/**
 * Guide profiles that moved (tj D2: one mapping in code, no table). Key = the id of a guide retired in
 * favour of another row (FA-1.86), or a profile's old address (FA-A.45); value = the id of the profile
 * that answers now.
 *
 * The target is resolved to its current slug at request time, so the redirect follows a renamed
 * slug and never points at a UUID: if the target has no public slug the page falls through to
 * its normal 404. The retired row itself is suspended + hidden in the database; its inquiries keep
 * their historical `assigned_guide_id`.
 */
const MOVED_GUIDES: Readonly<Record<string, string>> = {
  // Josh Hart — duplicate row → the profile that carries the offer
  'cd8f48f1-0633-4832-9c56-0f2cb4c7ee6d': '1a30602e-05f8-4a5d-a89f-76b4d53843a4',
  // Addresses that carried a company's name (tj, 2026-12-30: no company names on profiles). While a
  // guide still has the old address in the database, the page there opens as before.
  'lapland-fishing-ltd-finland': '30e804b6-368b-4dbc-947d-7eb3d4650a21',
  'southeast-fishing-finland':   '58241085-3e41-4e55-a581-5f5cd57fc97d',
  'marcin-go-fishing-norway':    '3af2c7a2-9d2a-4d4c-b8c9-90db93e7f70f',
  'natales-fly-fishing':         'dc08aaaf-950a-4858-9c31-7770fdd7c7c0',
  'flywise-anglers':             '1dfdc1ed-1f98-40e6-a58f-dfbc7402a0d3',
  'kjoft-northern-sweden':       '1947875e-a1bc-4fdf-a32a-8330346953ac',
  'pexfish-piotr-sweden':        'e055a87f-cbc9-4eb9-bcbf-3e71ea7814d6',
  'dan-bjurshammar-fiskedan':    '23004f13-2281-4e62-a39b-52d620e93d36',
}

/** Id of the profile that answers for a retired id or an old address, or `null`. */
export function movedGuideTarget(idOrSlug: string): string | null {
  return MOVED_GUIDES[idOrSlug.toLowerCase()] ?? null
}
