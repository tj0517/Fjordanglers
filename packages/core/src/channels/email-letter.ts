/**
 * A personal reply as a mail (FA-7.19): a plain letter — no graphics — with a small signature footer.
 *
 * What was typed is what is stored in `messages`; only the mail that goes out is dressed here:
 * a typed sign-off at the very end ("Tymon", "FjordAnglers") gives way to the footer, so the name
 * appears once. Everything typed is escaped: a letter is text, never HTML.
 */
import { SITE_URL } from '@fa/db/shared/site'

const URL_RE = /\bhttps?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]/g

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// ─── Sign-off ─────────────────────────────────────────────────────────────────

const NAME = String.raw`(?:tymon|fjord\s?anglers)`
const FILLER = String.raw`(?:from|at|the|team|co-?founder)`
const SEP = String.raw`[\s,.\-–—|·/]`
/** A line made of nothing but our names: "Tymon", "FjordAnglers", "Tymon, FjordAnglers", "Tymon from FjordAnglers". */
const SIGN_OFF_LINE = new RegExp(String.raw`^${SEP}*(?:${FILLER}${SEP}+)*${NAME}(?:${SEP}+(?:${NAME}|${FILLER}))*${SEP}*$`, 'i')
/** "Best, Tymon, FjordAnglers": a short closing, a comma, then nothing but our names. */
const CLOSING_WITH_NAMES = new RegExp(String.raw`^([^,.!?:;]{1,40}),\s*${NAME}(?:${SEP}+(?:${NAME}|${FILLER}))*${SEP}*$`, 'i')
const CLOSING_MAX_WORDS = 4

/**
 * The letter without a typed sign-off at its very end. Only the end is touched: a name anywhere
 * else stays, and a letter that is nothing but a sign-off is left as it is.
 */
export function stripSignOff(body: string): string {
  const lines = body.replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n')
  const dropBlank = () => { while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop() }

  while (lines.length > 0 && SIGN_OFF_LINE.test(lines[lines.length - 1].trim())) {
    lines.pop()
    dropBlank()
  }
  const last = lines[lines.length - 1]
  const closing = last != null ? CLOSING_WITH_NAMES.exec(last.trim()) : null
  if (closing != null && closing[1].trim().split(/\s+/).length <= CLOSING_MAX_WORDS) {
    lines[lines.length - 1] = `${closing[1].trim()},`
  }
  const stripped = lines.join('\n')
  return stripped.trim() === '' ? body.replace(/\r\n?/g, '\n').replace(/\s+$/, '') : stripped
}

// ─── The mail ─────────────────────────────────────────────────────────────────

export interface LetterOptions {
  /** Where the footer image is loaded from. Default: the public site. */
  assetBase?: string
  /** Names of the attached files, listed in the plain-text part. */
  attachmentNames?: readonly string[]
}

const FOOTER_NAME = 'Tymon'
const FOOTER_ROLE = 'Co-founder, FjordAnglers'
const FOOTER_LINK = 'fjordanglers.com'

function footerHtml(assetBase: string): string {
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px">',
    '<tr>',
    `<td style="vertical-align:middle;padding-right:14px"><img src="${escapeHtml(assetBase)}/brand/sygnet.png" width="56" alt="" style="display:block;width:56px;height:auto"></td>`,
    '<td style="vertical-align:middle;font-family:Arial,Helvetica,sans-serif">',
    `<div style="font-family:Georgia,'Times New Roman',serif;font-weight:700;font-size:20px;line-height:24px;color:#0A2E4D">${FOOTER_NAME}</div>`,
    `<div style="font-size:14px;line-height:20px;color:#4F6275">${FOOTER_ROLE}</div>`,
    `<div style="font-size:14px;line-height:20px"><a href="${SITE_URL}" style="color:#E67E50;font-weight:700;text-decoration:none">${FOOTER_LINK}</a></div>`,
    '</td>',
    '</tr>',
    '</table>',
  ].join('')
}

/** The HTML part: the letter in 16/26 px Arial, links clickable, then the signature footer. */
export function textToHtml(body: string, { assetBase = SITE_URL }: LetterOptions = {}): string {
  const text = stripSignOff(body)
  let out = ''
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    const i = m.index ?? 0
    out += escapeHtml(text.slice(last, i))
    const url = escapeHtml(m[0])
    out += `<a href="${url}" style="color:#0A2E4D">${url}</a>`
    last = i + m[0].length
  }
  out += escapeHtml(text.slice(last))
  const paragraphs = out
    .split(/\n{2,}/)
    .map(p => `<p style="margin:0 0 16px 0">${p.replace(/\n/g, '<br>')}</p>`)
    .join('\n')
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:26px;color:#1F3347">${paragraphs}\n${footerHtml(assetBase)}</div>`
}

/** The plain-text part: the same letter, the same footer, and the names of attached files. */
export function letterText(body: string, { attachmentNames = [] }: LetterOptions = {}): string {
  const text = stripSignOff(body)
  const footer = `${FOOTER_NAME}\n${FOOTER_ROLE}\n${FOOTER_LINK}`
  const attached = attachmentNames.length > 0 ? `\n\nAttached: ${attachmentNames.join(', ')}` : ''
  return `${text}${text.endsWith(',') ? '\n' : '\n\n'}${footer}${attached}`
}
