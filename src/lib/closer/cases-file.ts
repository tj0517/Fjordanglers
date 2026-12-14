/**
 * FA-S.01 — a cases file for `pnpm closer:replay --cases <file>` (tj 2026-12-13): real inquiries
 * picked and scrubbed once, plus a snapshot of the knowledge, so the replay runs with no database
 * and no Supabase key — only the model key.
 *
 * Plain text, one section per marker line `<<<…>>>`:
 *
 *   <<<sms_rules>>>              the SMS rules block
 *   <<<tone>>>                   a Tone entry (may repeat)
 *   <<<destination Iceland>>>    the Destination entry of one country
 *   <<<case>>>                   key: value lines — id, name, phone, country, trip_length,
 *                                party_size, status, created_at, page_slug, page_title,
 *                                requested_dates (comma list), brief (one-line JSON)
 *   <<<form>>>                   the inquiry's form text (belongs to the case above)
 *   <<<in 2026-09-30T16:21Z>>>   a client message
 *   <<<out admin 2026-…>>>       our message (by: admin | agent)
 *
 * The file holds client words: it lives in scripts/closer-replay/in/ (gitignored), never in git.
 */

import type { KnowledgeEntry } from '@/lib/ai/knowledge'
import type { CloserInquiryRow, CloserThreadRow } from '@/lib/supabase/queries'
import type { CloserKnowledge } from './knowledge'

export interface CasesPack {
  rows:       CloserInquiryRow[]
  threads:    Map<string, CloserThreadRow[]>
  pageTitles: Map<string, string>
  /** Knowledge for a country (case-insensitive); a country with no Destination gets tone + rules only. */
  knowledgeFor: (country: string | null) => CloserKnowledge
}

const MARKER = /^<<<(.+)>>>\s*$/

export function parseCasesFile(text: string): CasesPack {
  const sections: { head: string; body: string }[] = []
  let current: { head: string; lines: string[] } | null = null
  for (const line of text.split(/\r?\n/)) {
    const m = MARKER.exec(line)
    if (m != null) {
      if (current != null) sections.push({ head: current.head, body: current.lines.join('\n').trim() })
      current = { head: m[1]!.trim(), lines: [] }
    } else if (current != null) {
      current.lines.push(line)
    }
  }
  if (current != null) sections.push({ head: current.head, body: current.lines.join('\n').trim() })

  let smsRules = ''
  const tone: KnowledgeEntry[] = []
  const destinations = new Map<string, KnowledgeEntry>()
  const rows: CloserInquiryRow[] = []
  const threads = new Map<string, CloserThreadRow[]>()
  const pageTitles = new Map<string, string>()
  let row: CloserInquiryRow | null = null

  for (const [i, s] of sections.entries()) {
    const [word, ...rest] = s.head.split(/\s+/)
    if (word === 'sms_rules') {
      smsRules = s.body
    } else if (word === 'tone') {
      tone.push({ id: `file-tone-${i}`, kind: 'tone', country: null, guide_id: null, title: 'tone', body: s.body })
    } else if (word === 'destination') {
      const country = rest.join(' ')
      if (country === '') throw new Error(`section ${i + 1}: <<<destination>>> needs a country`)
      destinations.set(country.toLowerCase(), { id: `file-dest-${country}`, kind: 'destination', country, guide_id: null, title: country, body: s.body })
    } else if (word === 'case') {
      const f = new Map<string, string>()
      for (const line of s.body.split('\n')) {
        const kv = /^([a-z_]+):\s?(.*)$/.exec(line.trim())
        if (kv != null) f.set(kv[1]!, kv[2]!.trim())
      }
      const id = f.get('id')
      if (id == null || id === '') throw new Error(`section ${i + 1}: a case needs an id`)
      const val = (k: string) => { const v = f.get(k); return v == null || v === '' || v === 'null' ? null : v }
      row = {
        id,
        angler_name:        val('name') ?? 'Client',
        angler_phone:       val('phone'),
        trip_country:       val('country'),
        trip_length:        val('trip_length'),
        brief:              val('brief') != null ? JSON.parse(val('brief')!) : null,
        message:            null,
        requested_dates:    val('requested_dates')?.split(',').map(d => d.trim()).filter(d => d !== '') ?? [],
        party_size:         val('party_size') != null ? Number(val('party_size')) : null,
        created_at:         val('created_at') ?? new Date().toISOString(),
        status:             val('status') ?? 'new',
        experience_page_id: null,
        trip_id:            null,
        page_slug:          val('page_slug'),
      }
      rows.push(row)
      threads.set(id, [])
      const title = val('page_title')
      if (title != null) pageTitles.set(id, title)
    } else if (word === 'form' || word === 'in' || word === 'out') {
      if (row == null) throw new Error(`section ${i + 1}: <<<${word}>>> before any <<<case>>>`)
      if (word === 'form') { row.message = s.body; continue }
      const at = word === 'in' ? rest[0] : rest[1]
      if (at == null || Number.isNaN(Date.parse(at))) throw new Error(`section ${i + 1}: <<<${s.head}>>> needs a date`)
      threads.get(row.id)!.push({
        direction:   word === 'in' ? 'inbound' : 'outbound',
        channel:     'email',
        body:        s.body,
        drafted_by:  word === 'out' ? (rest[0] ?? 'admin') : null,
        occurred_at: new Date(at).toISOString(),
      })
    } else {
      throw new Error(`section ${i + 1}: unknown marker <<<${s.head}>>>`)
    }
  }

  for (const t of threads.values()) t.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))

  return {
    rows,
    threads,
    pageTitles,
    knowledgeFor: country => ({
      destination: country != null ? destinations.get(country.toLowerCase()) ?? null : null,
      tone,
      smsRules,
    }),
  }
}
