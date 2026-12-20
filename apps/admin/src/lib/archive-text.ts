/** Words of the Import page. */
import type { ImportResult } from '@fa/core/archive/import'

const CHANNELS: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', email: 'E-mail', imessage: 'iMessage', profile: 'Guide profile',
}
export const channelText = (channel: string | null): string => (channel == null ? '' : CHANNELS[channel] ?? channel)

const MEDIA: Record<string, string> = {
  photo: 'Photo', video: 'Video', voice: 'Voice message', sticker: 'Sticker', file: 'File', location: 'Location', contact: 'Contact', media: 'Media',
}
export const mediaText = (media: string[]): string => media.map(kind => `[${MEDIA[kind] ?? kind}]`).join(' ')

export const counted = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

type Refusal = Extract<ImportResult, { ok: false }>['code']
export const REFUSALS: Record<Refusal, string> = {
  unknown_format: 'This file is not an export the panel knows. Nothing was saved. For Instagram and Messenger, choose JSON when you request the download.',
  which_platform: 'Nothing was saved: the file does not say whether it is Instagram or Messenger. Upload the whole .zip, or put “instagram” or “messenger” in the file name.',
  too_large:      'Nothing was saved: the file holds too much text for one import. Split the export into smaller parts.',
  unsafe_zip:     'Nothing was saved: the .zip contains unsafe file paths.',
  empty:          'Nothing was saved: there are no messages in this file.',
  gone:           'Nothing was saved: the upload did not arrive. Please try again.',
}
export const FAILED = 'Something went wrong. Check the list of imports below, then upload the file again: nothing will be doubled.'
