/**
 * The custom offer of a client (FA-A.35): the marker on the inquiry and the versions of its file.
 *
 * SERVER-ONLY, guarded by the caller (requireStaff() in the panel, the shared secret on the site), which
 * passes the person as the actor. The guide never gets the file. Each change is one database function:
 * the change and its event in one transaction (20261223200000_fa_a35_client_offer_file.sql); a change
 * based on a file that is no longer the current one is refused as stale.
 *
 * An upload is two calls around the browser: prepareOfferUpload() checks the name and the announced size
 * and issues a signed upload URL for one object; finishOfferUpload() reads what really arrived, decides
 * from its content, and only then records it. Anything refused is removed from storage. Signed URLs and
 * upload tokens are never logged.
 */
import { randomUUID } from 'node:crypto'
import { namesOf } from '@fa/db/auth/names'
import type { DbClient } from '@fa/db/db-client'
import { CLIENT_OFFERS_BUCKET, OFFER_FILE_TYPE_TEXT, checkOfferFile, offerFileNameOfPath, type OfferFileExt } from '@fa/db/shared/client-offer'
import { opensInBrowser } from '@fa/db/shared/message-attachments'
import type { EventActor } from '../events/emit'
import { call, CareError, personOf } from '../inquiries/care-write'
import { looksLike } from '../messages/attachments'
import { isWordFile } from './word-file'

/** How long a link to the file lives. */
const LINK_SECONDS = 60
const NOT_ARRIVED = 'The file did not arrive. Please try again.'

export interface OfferFile {
  id:   string
  name: string
  size: number
  /** Who uploaded it; null for a deleted account. */
  by:   string | null
  at:   string
}

export interface ClientOffer {
  /** "This client has a custom offer". */
  on:       boolean
  current:  OfferFile | null
  /** Replaced and removed files, the newest first. */
  previous: OfferFile[]
}

/** The marker and the files, for the card; null when there is no such inquiry. */
export async function readClientOffer(client: DbClient, inquiryId: string): Promise<ClientOffer | null> {
  const [inquiry, files] = await Promise.all([
    client.from('inquiries').select('has_custom_offer').eq('id', inquiryId).maybeSingle(),
    client.from('client_offer_files').select('id, name, size_bytes, uploaded_by, created_at, retired_at')
      .eq('inquiry_id', inquiryId).order('created_at', { ascending: false }).order('id'),
  ])
  if (inquiry.error != null) throw new Error(`client offer: ${inquiry.error.message}`)
  if (files.error != null) throw new Error(`client offer files: ${files.error.message}`)
  if (inquiry.data == null) return null

  const people = await namesOf([...new Set(files.data.map(f => f.uploaded_by))])
  const view = (f: (typeof files.data)[number]): OfferFile => ({
    id: f.id, name: f.name, size: f.size_bytes, by: people[f.uploaded_by] ?? null, at: f.created_at,
  })
  const current = files.data.find(f => f.retired_at == null)
  return {
    on:       inquiry.data.has_custom_offer,
    current:  current == null ? null : view(current),
    previous: files.data.filter(f => f.retired_at != null).map(view),
  }
}

/** The marker on or off. Turning it off keeps the files. */
export async function markClientOffer(client: DbClient, inquiryId: string, { on, actor }: { on: boolean; actor: EventActor }): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('client_offer_mark', { p_inquiry_id: inquiryId, p_actor: person, p_on: on }))
}

export interface OfferUpload { path: string; token: string; contentType: string }

/** A signed upload URL for one new object of this inquiry. Nothing is recorded yet. */
export async function prepareOfferUpload(client: DbClient, input: { inquiryId: string; fileName: string; size: number }): Promise<OfferUpload> {
  const file = checkOfferFile(input.fileName, input.size)
  if (!file.ok) throw new CareError(file.message)
  const { data: inquiry, error: inquiryError } = await client.from('inquiries').select('id').eq('id', input.inquiryId).maybeSingle()
  if (inquiryError != null) throw new Error(`inquiry: ${inquiryError.message}`)
  if (inquiry == null) throw new CareError('This inquiry does not exist.')

  const path = `${inquiry.id}/${randomUUID()}/${file.name}`
  const { data, error } = await client.storage.from(CLIENT_OFFERS_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (error != null || data == null) {
    console.error('[client-offer] signed upload:', error?.message ?? 'no data')
    throw new CareError('The upload could not start. Try again.')
  }
  return { path, token: data.token, contentType: file.contentType }
}

const isRealFile = (ext: OfferFileExt, bytes: Uint8Array) => (ext === 'pdf' ? looksLike('pdf', bytes) : isWordFile(bytes))

async function isRecorded(client: DbClient, path: string): Promise<boolean> {
  const { data, error } = await client.from('client_offer_files').select('id').eq('path', path).maybeSingle()
  if (error != null) throw new Error(`client offer files: ${error.message}`)
  return data != null
}

async function removeObject(client: DbClient, path: string): Promise<void> {
  const { error } = await client.storage.from(CLIENT_OFFERS_BUCKET).remove([path])
  if (error != null) console.error('[client-offer] could not remove a refused file:', error.message)
}

/**
 * Makes the file that arrived at `path` the current one. `expectedFileId`: the current file the person
 * saw, null when there was none. A second call for the same file changes nothing. Returns the new file,
 * or null when another call recorded it.
 */
export async function finishOfferUpload(
  client: DbClient, input: { inquiryId: string; path: string; expectedFileId: string | null; actor: EventActor },
): Promise<string | null> {
  const { inquiryId, path } = input
  const person = personOf(input.actor)
  const name = offerFileNameOfPath(path, inquiryId)
  if (name == null) throw new CareError(NOT_ARRIVED)
  if (await isRecorded(client, path)) return null

  const { data, error } = await client.storage.from(CLIENT_OFFERS_BUCKET).download(path)
  if (error != null || data == null) throw new CareError(NOT_ARRIVED)
  const bytes = new Uint8Array(await data.arrayBuffer())
  const file = checkOfferFile(name, bytes.length)
  const refusal = !file.ok ? file.message
    : data.type !== file.contentType || !isRealFile(file.ext, bytes) ? OFFER_FILE_TYPE_TEXT
    : null
  if (!file.ok || refusal != null) {
    await removeObject(client, path)
    throw new CareError(refusal ?? OFFER_FILE_TYPE_TEXT)
  }

  try {
    let added: string | null = null
    await call(async () => {
      const answer = await client.rpc('client_offer_file_add', {
        p_inquiry_id: inquiryId, p_actor: person, p_path: path, p_name: file.name, p_mime_type: file.contentType,
        p_size_bytes: bytes.length, p_expected_file_id: input.expectedFileId ?? undefined,
      })
      added = answer.data
      return answer
    })
    return added
  } catch (refused) {
    // The same file recorded by another call a moment ago is a success; its object must stay.
    if (await isRecorded(client, path)) return null
    await removeObject(client, path)
    throw refused
  }
}

/** Withdraws the current file; it moves to the previous ones. */
export async function withdrawOfferFile(client: DbClient, inquiryId: string, { fileId, actor }: { fileId: string; actor: EventActor }): Promise<void> {
  const person = personOf(actor)
  await call(() => client.rpc('client_offer_file_withdraw', { p_inquiry_id: inquiryId, p_actor: person, p_file_id: fileId }))
}

/** A short-lived link to one version, current or previous; null when it is not one of this inquiry's. */
export async function offerFileUrl(client: DbClient, input: { inquiryId: string; fileId: string }): Promise<string | null> {
  const { data: file, error } = await client.from('client_offer_files').select('path, name')
    .eq('id', input.fileId).eq('inquiry_id', input.inquiryId).maybeSingle()
  if (error != null) throw new Error(`client offer files: ${error.message}`)
  if (file == null) return null
  const { data, error: signError } = await client.storage.from(CLIENT_OFFERS_BUCKET)
    .createSignedUrl(file.path, LINK_SECONDS, opensInBrowser(file.name) ? undefined : { download: file.name })
  if (signError != null || data == null) {
    console.error('[client-offer] signed link:', signError?.message ?? 'no data')
    return null
  }
  return data.signedUrl
}

/** The version `fileId` when it is this inquiry's current offer and the marker is on; null otherwise. */
export async function currentOfferFile(client: DbClient, inquiryId: string, fileId: string): Promise<{ path: string; name: string } | null> {
  const { data, error } = await client.from('client_offer_files')
    .select('path, name, inquiry:inquiries!inner(has_custom_offer)')
    .eq('id', fileId).eq('inquiry_id', inquiryId).is('retired_at', null).eq('inquiry.has_custom_offer', true).maybeSingle()
  if (error != null) throw new Error(`client offer files: ${error.message}`)
  return data == null ? null : { path: data.path, name: data.name }
}

/** What the file holds, for the reply that carries it. */
export async function readOfferBytes(client: DbClient, path: string): Promise<Uint8Array | null> {
  const { data, error } = await client.storage.from(CLIENT_OFFERS_BUCKET).download(path)
  return error != null || data == null ? null : new Uint8Array(await data.arrayBuffer())
}
