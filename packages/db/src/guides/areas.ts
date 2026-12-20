/**
 * The areas where a guide works (FA-A.12): read, draw, rename, reshape, delete.
 *
 * Same contract as ./price-list: server-only, the caller guards first and passes the person's id, each
 * write is one transaction with its `audit_log` rows. The database checks that the area is this guide's
 * and still the version the person was looking at.
 */
import { createServiceClient } from '../server'
import { readAreaName, readAreaShape, type AreaShape, type Read } from '../shared/guides/area'
import { GuideFactError, factError } from './facts-shared'
import { clashArgs, type ClashAnswer } from './price-list'

export interface GuideArea {
  id:      string
  name:    string
  version: number
  shape:   AreaShape
}

function valid<T>(read: Read<T>): T {
  if (!read.ok) throw new GuideFactError('invalid', read.message)
  return read.value
}
/** A fresh object, because the generated argument type is `Json`. */
const shapeArg = (shape: AreaShape) => ({ ...valid(readAreaShape(shape)) })

/** The guide's current areas by name. */
export async function readGuideAreas(guideId: string): Promise<GuideArea[]> {
  const { data, error } = await createServiceClient().from('guide_areas')
    .select('id, name, version, shape').eq('guide_id', guideId).is('deleted_at', null)
  if (error != null) throw factError(error)
  return data
    .map(({ id, name, version, shape }) => ({ id, name, version, shape: valid(readAreaShape(shape)) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** In force at once. Returns the new area's id. */
export async function addGuideArea(input: { guideId: string; name: string; shape: AreaShape; actorId: string }): Promise<string> {
  const { data, error } = await createServiceClient().rpc('guide_area_create', {
    p_guide_id: input.guideId, p_name: valid(readAreaName(input.name)), p_shape: shapeArg(input.shape), p_actor: input.actorId,
  })
  if (error != null) throw factError(error)
  return data
}

interface AreaChange { guideId: string; areaId: string; version: number; actorId: string }
const changeArgs = ({ guideId, areaId, version, actorId }: AreaChange) =>
  ({ p_guide_id: guideId, p_id: areaId, p_version: version, p_actor: actorId })

export async function renameGuideArea(input: AreaChange & { name: string }): Promise<void> {
  const { error } = await createServiceClient()
    .rpc('guide_area_rename', { ...changeArgs(input), p_name: valid(readAreaName(input.name)) })
  if (error != null) throw factError(error)
}

export async function reshapeGuideArea(input: AreaChange & { shape: AreaShape }): Promise<void> {
  const { error } = await createServiceClient()
    .rpc('guide_area_reshape', { ...changeArgs(input), p_shape: shapeArg(input.shape) })
  if (error != null) throw factError(error)
}

/**
 * `pinned`: the prices the person was shown. `choice`, one for all of them, is needed when there are
 * any: they become valid for all areas, or go to history. `answer` settles a clash with prices already
 * valid for all areas, like the answer of `addPriceEntry`. Refused = nothing changed.
 */
export async function deleteGuideArea(input: AreaChange & {
  pinned: string[]; choice: 'all_areas' | 'history' | null; answer?: ClashAnswer
}): Promise<void> {
  const { error } = await createServiceClient().rpc('guide_area_delete', {
    ...changeArgs(input), p_pinned: input.pinned, p_choice: input.choice ?? undefined, ...clashArgs(input.answer),
  })
  if (error != null) throw factError(error)
}
