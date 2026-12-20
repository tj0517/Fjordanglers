import { Strong, TeamLayout, color, font } from './_shared'
import { oneLine } from './format'

export interface OfferSlaRow {
  name: string
  country: string
  status: string
  /** Full hours since the inquiry came in. */
  hours: number
  /** The inquiry in the admin panel. */
  adminUrl: string
}

export interface OfferSlaFaEmailProps {
  /** Inquiries waiting for an offer for more than 48 hours, longest first. */
  rows: OfferSlaRow[]
  /** The list of inquiries in the admin panel. */
  listUrl: string
  assetBase?: string
}

/** Waiting longer than this is the second, louder level. */
const LOUD_AFTER_HOURS = 72

function countLabel(count: number): string {
  return `${count} inquir${count === 1 ? 'y' : 'ies'}`
}

/** "[SLA] 3 inquiries without offer" */
export function offerSlaFaSubject(props: OfferSlaFaEmailProps): string {
  return oneLine(`[SLA] ${countLabel(props.rows.length)} without offer`)
}

function summaryOf(rows: OfferSlaRow[]): string {
  return `${countLabel(rows.length)} ${rows.length === 1 ? 'has' : 'have'} been waiting for an offer for more than 48 hours.`
}

const headCell = {
  padding: '0 10px 8px 0',
  textAlign: 'left' as const,
  fontSize: '11px',
  lineHeight: '14px',
  fontWeight: 700,
  letterSpacing: '.07em',
  textTransform: 'uppercase' as const,
  color: color.meta,
}

const cell = {
  padding: '9px 10px 9px 0',
  borderTop: `1px solid ${color.line}`,
  fontSize: '14px',
  lineHeight: '20px',
  color: color.text,
  verticalAlign: 'top' as const,
}

export function OfferSlaFaEmail({ rows, listUrl, assetBase }: OfferSlaFaEmailProps) {
  const longest = rows.reduce((max, row) => Math.max(max, row.hours), 0)
  return (
    <TeamLayout
      preview={summaryOf(rows)}
      tag="Offer SLA"
      tagTone="action"
      title={`${countLabel(rows.length)} without an offer`}
      meta={<>Waiting for more than <Strong>48 hours</Strong>.</>}
      tiles={[
        { label: 'Waiting', value: String(rows.length) },
        { label: 'Longest', value: `${longest} h` },
        { label: 'Over 72 h', value: String(rows.filter(row => row.hours > LOUD_AFTER_HOURS).length) },
      ]}
      adminUrl={listUrl}
      assetBase={assetBase}
    >
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ marginTop: '22px', fontFamily: font.body }}>
        <thead>
          <tr>
            <th style={headCell}>Name</th>
            <th style={headCell}>Country</th>
            <th style={headCell}>Status</th>
            <th style={{ ...headCell, paddingRight: 0, textAlign: 'right' }}>Waiting</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              <td style={cell}>
                <a href={row.adminUrl} style={{ color: color.navy, fontWeight: 700, textDecoration: 'underline' }}>{row.name}</a>
              </td>
              <td style={cell}>{row.country}</td>
              <td style={cell}>{row.status}</td>
              <td style={{ ...cell, paddingRight: 0, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: row.hours > LOUD_AFTER_HOURS ? color.orange : color.navy }}>
                {row.hours} h
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TeamLayout>
  )
}

export function offerSlaFaText({ rows, listUrl }: OfferSlaFaEmailProps): string {
  return [
    summaryOf(rows),
    rows.map(row => `${row.hours} h · ${row.name} · ${row.country} · ${row.status}\n${row.adminUrl}`).join('\n\n'),
    `Open in admin:\n${listUrl}`,
  ].join('\n\n')
}
