'use server'

import { dataChanged } from '@/lib/data-changed'
import { requireStaff } from '@fa/db/auth/guards'
import type { DbClient } from '@fa/db/db-client'
import { createServiceClient } from '@fa/db/server'
import { CareError } from '@fa/core/inquiries/care-write'
import { openIncident, resolveIncident } from '@fa/core/inquiries/incidents'
import { OpenIncidentInput, ResolveIncidentInput } from '@fa/core/inquiries/screen-input'
import type { SaveResult } from '@/lib/save-result'

// Problems on trips (FA-A.38). Each action: who is calling, then the shape of the input, then one @fa/core
// function with that person's id. Arguments are `unknown`: anyone can post anything to a server action.

const BAD_INPUT: SaveResult = { ok: false, reason: 'refused', message: 'Not saved: write a few words, 4,000 characters at most.' }

async function save(inquiryId: string, write: (db: DbClient) => Promise<void>): Promise<SaveResult> {
  let result: SaveResult = { ok: true }
  try {
    await write(createServiceClient())
  } catch (error) {
    if (error instanceof CareError) result = { ok: false, reason: error.stale ? 'stale' : 'refused', message: error.message }
    else {
      console.error('[admin/incidents] save failed:', error instanceof Error ? error.message : 'unknown error')
      result = { ok: false, reason: 'refused', message: 'Not saved. Please try again.' }
    }
  }
  await dataChanged(`/inquiries/${inquiryId}`)
  // The same problem stands on the guide's card.
  await dataChanged('/guides', 'layout')
  return result
}

export async function addProblem(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = OpenIncidentInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, what } = parsed.data
  return save(inquiryId, db => openIncident(db, inquiryId, { what, actor: { kind: 'admin', id: userId } }))
}

export async function resolveProblem(input: unknown): Promise<SaveResult> {
  const { userId } = await requireStaff()
  const parsed = ResolveIncidentInput.safeParse(input)
  if (!parsed.success) return BAD_INPUT
  const { inquiryId, incidentId, outcome } = parsed.data
  return save(inquiryId, db => resolveIncident(db, inquiryId, { incidentId, outcome, actor: { kind: 'admin', id: userId } }))
}
