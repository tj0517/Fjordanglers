import type { ReactNode } from 'react'
import { CARD, SECTION_TITLE } from '@/components/ui/controls'

/**
 * The charts of Numbers (FA-A.32): plain SVG and boxes drawn on the server, no library and no script.
 * Every mark has a tooltip with its exact number, and every chart has its table on the same screen or
 * the next tab. A colour never stands alone: a name or a number is beside it.
 */

/** What a mark stands for; the colours are the tokens of globals.css. */
export type Ink = 'new' | 'collecting' | 'guide' | 'offer' | 'payment' | 'paid' | 'none' | 'previous' | 'up' | 'down' | 'bad' | 'flat'

// Full class names, so that Tailwind finds them.
const BG: Record<Ink, string> = {
  new: 'bg-phase-new', collecting: 'bg-phase-collecting', guide: 'bg-phase-guide', offer: 'bg-phase-offer', payment: 'bg-phase-payment',
  paid: 'bg-phase-paid', none: 'bg-chart-none', previous: 'bg-chart-previous', up: 'bg-up-mark', down: 'bg-down-mark', bad: 'bg-bad-mark', flat: 'bg-faint',
}
const FILL: Record<Ink, string> = {
  new: 'fill-phase-new', collecting: 'fill-phase-collecting', guide: 'fill-phase-guide', offer: 'fill-phase-offer', payment: 'fill-phase-payment',
  paid: 'fill-phase-paid', none: 'fill-chart-none', previous: 'fill-chart-previous', up: 'fill-up-mark', down: 'fill-down-mark', bad: 'fill-bad-mark', flat: 'fill-faint',
}
const STROKE: Record<Ink, string> = {
  new: 'stroke-phase-new', collecting: 'stroke-phase-collecting', guide: 'stroke-phase-guide', offer: 'stroke-phase-offer', payment: 'stroke-phase-payment',
  paid: 'stroke-phase-paid', none: 'stroke-chart-none', previous: 'stroke-chart-previous', up: 'stroke-up-mark', down: 'stroke-down-mark', bad: 'stroke-bad-mark', flat: 'stroke-faint',
}

type Tone = 'up' | 'down' | 'bad' | 'flat'

/** Better: green. Down by up to 20: orange. Down by more: red. No change, or nothing to compare with: grey. */
export function toneOf(change: number | null): Tone {
  if (change == null || change === 0) return 'flat'
  if (change > 0) return 'up'
  return change >= -20 ? 'down' : 'bad'
}

const TONE: Record<Tone, string> = {
  up: 'bg-up-wash text-up', down: 'bg-down-wash text-down', bad: 'bg-bad-wash text-danger', flat: 'bg-line-soft text-subtle',
}

/**
 * The change against the previous period, with an arrow, so the colour is never the only sign.
 * `undefined`: there is no previous period (All time), nothing is drawn. `null`: there is one, but nothing to compare with.
 */
export function Delta({ value, unit = '%' }: { value: number | null | undefined; unit?: '%' | ' pts' }) {
  if (value === undefined) return null
  const tone = toneOf(value)
  const text = value == null ? '—' : value === 0 ? `0${unit}` : `${value > 0 ? '▲ +' : '▼ −'}${Math.abs(value)}${unit}`
  return <span data-delta={tone} className={`inline-flex h-5 items-center whitespace-nowrap rounded-[4px] px-1.5 text-xs font-semibold ${TONE[tone]}`}>{text}</span>
}

export interface LegendItem { name: string; ink: Ink }

export function ChartCard({ title, sub, legend, children }: { title: string; sub: string; legend?: LegendItem[]; children: ReactNode }) {
  return (
    <section className={`${CARD} flex min-w-0 flex-col gap-3 px-4 py-3.5 lg:px-5 lg:py-4`} data-chart={title}>
      <div>
        <h2 className={SECTION_TITLE}>{title}</h2>
        <p className="text-[12.5px] text-muted">{sub}</p>
      </div>
      {legend != null && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-subtle">
          {legend.map(({ name, ink }) => (
            <span key={name} className="inline-flex items-center gap-1.5"><i aria-hidden className={`size-2.5 rounded-[2px] ${BG[ink]}`} />{name}</span>
          ))}
        </div>
      )}
      {children}
    </section>
  )
}

// One drawing for a wide card and one for a phone, so the letters keep their size; CSS shows the one that fits.
const SIZES = [
  { width: 522, bar: 20, ticks: 7, show: 'hidden max-w-[640px] sm:block' },
  { width: 326, bar: 12, ticks: 4, show: 'sm:hidden' },
] as const
const HEIGHT = 190

/** A round top for the axis (1, 2, 5 × 10ⁿ), at most four steps above zero. */
function axisOf(max: number): { step: number; top: number } {
  for (let scale = 1; ; scale *= 10) {
    for (const unit of [1, 2, 5]) {
      const step = unit * scale
      if (max / step <= 4) return { step, top: Math.max(step, Math.ceil(max / step) * step) }
    }
  }
}

interface Geometry { x: (index: number) => number; y: (value: number) => number; bar: number }

function Plot({ title, labels, max, format, draw }: { title: string; labels: string[]; max: number; format: (value: number) => string; draw: (g: Geometry) => ReactNode }) {
  const { step, top } = axisOf(max)
  const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
  return SIZES.map(({ width, bar, ticks, show }) => {
    const left = 10 + 6.5 * format(top).length
    const slot = (width - left) / Math.max(1, labels.length)
    const x = (index: number) => left + (index + 0.5) * slot
    const y = (value: number) => 10 + (HEIGHT - 34) * (1 - value / top)
    const every = Math.ceil(labels.length / ticks)
    return (
      <svg key={width} role="img" aria-label={`${title}; the numbers are in the tooltips and in the table`} viewBox={`0 0 ${width} ${HEIGHT}`} className={`h-auto w-full fill-muted text-[11.5px] ${show}`}>
        {lines.map(value => (
          <g key={value}>
            <line x1={left} x2={width} y1={y(value)} y2={y(value)} className={value === 0 ? 'stroke-chart-axis' : 'stroke-chart-grid'} />
            <text x={left - 6} y={y(value) + 4} textAnchor="end">{format(value)}</text>
          </g>
        ))}
        {labels.map((label, i) => (i % every === 0 ? <text key={`${i}-${label}`} x={x(i)} y={HEIGHT - 6} textAnchor="middle">{label}</text> : null))}
        {draw({ x, y, bar: Math.max(2, Math.min(bar, slot - 3)) })}
      </svg>
    )
  })
}

export interface Part { value: number; ink: Ink; name: string }

const sumOf = (parts: Part[]) => parts.reduce((sum, part) => sum + part.value, 0)

/** Columns, one per label, each a stack of parts with a 2 px gap between them and a round top. */
export function Columns({ title, labels, stacks, format = String }: { title: string; labels: string[]; stacks: Part[][]; format?: (value: number) => string }) {
  return (
    <Plot
      title={title} labels={labels} max={Math.max(0, ...stacks.map(sumOf))} format={format}
      draw={({ x, y, bar }) => stacks.map((parts, i) => {
        const shown = parts.filter(part => part.value > 0)
        let base = 0
        return shown.map((part, k) => {
          const bottom = y(base) - (k > 0 ? 2 : 0)
          base += part.value
          const height = bottom - y(base)
          if (height <= 0) return null
          const left = x(i) - bar / 2
          const round = k === shown.length - 1 ? Math.min(4, height, bar / 2) : 0
          return (
            <path
              key={`${i}-${part.name}`} className={FILL[part.ink]}
              d={`M${left} ${bottom}V${bottom - height + round}q0 ${-round} ${round} ${-round}h${bar - 2 * round}q${round} 0 ${round} ${round}V${bottom}Z`}
            >
              <title>{`${labels[i]} · ${part.name}: ${format(part.value)}`}</title>
            </path>
          )
        })
      })}
    />
  )
}

export interface Series { values: number[]; ink: Ink; name: string }

/** Lines over the same labels. The last point is marked; every point has its number on hover. */
export function Lines({ title, labels, series }: { title: string; labels: string[]; series: Series[] }) {
  return (
    <Plot
      title={title} labels={labels} max={Math.max(0, ...series.flatMap(s => s.values))} format={String}
      draw={({ x, y }) => series.map(({ values, ink, name }) => (
        <g key={name}>
          <polyline fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className={STROKE[ink]} points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')} />
          {values.map((value, i) => (
            <g key={i}>
              {i === values.length - 1 && <circle cx={x(i)} cy={y(value)} r={4} strokeWidth={2} className={`${FILL[ink]} stroke-surface`} />}
              <circle cx={x(i)} cy={y(value)} r={8} fillOpacity={0}><title>{`${labels[i]} · ${name}: ${value}`}</title></circle>
            </g>
          ))}
        </g>
      ))}
    />
  )
}

/** The small line under a number: how it went bucket by bucket. Decoration only; the chart below has the numbers. */
export function Spark({ values, ink }: { values: number[]; ink: Ink }) {
  if (values.length < 2) return null
  const max = Math.max(1, ...values)
  const points = values.map((value, i) => `${(i / (values.length - 1)) * 120},${26 - (value / max) * 24}`).join(' ')
  return (
    <svg aria-hidden viewBox="0 0 120 28" preserveAspectRatio="none" className="mt-1 block h-7 w-full">
      <polyline fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" className={STROKE[ink]} points={points} />
    </svg>
  )
}

export interface BarRow {
  key:       string
  label:     string
  parts:     Part[]
  /** What stands at the end of the row: the number and its change. */
  right:     ReactNode
  /** The same row in the previous period, drawn as a thin mark; null or 0 draws none. */
  previous?: number | null
}

/** Rows of bars with a shared scale. `max` fixes the scale (100 for a percentage); otherwise the longest row sets it. */
export function Bars({ rows, format = String, max }: { rows: BarRow[]; format?: (value: number) => string; max?: number }) {
  const scale = max ?? Math.max(1, ...rows.map(row => Math.max(sumOf(row.parts), row.previous ?? 0)))
  const share = (value: number) => `${(Math.min(value, scale) / scale) * 94}%`
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-[13px]">
      {rows.map(row => (
        <div key={row.key} className="contents" data-bar={row.key}>
          <span className="truncate" title={row.label}>{row.label}</span>
          <div className="relative flex h-[18px] gap-0.5">
            {row.parts.filter(part => part.value > 0).map(part => (
              <span key={part.name} title={`${part.name}: ${format(part.value)}`} style={{ width: share(part.value) }} className={`h-full last-of-type:rounded-r-[4px] ${BG[part.ink]}`} />
            ))}
            {row.previous != null && row.previous > 0 && (
              <i title={`Previous period: ${format(row.previous)}`} style={{ left: share(row.previous) }} className="absolute -top-[3px] h-6 w-0.5 bg-muted" />
            )}
          </div>
          <span className="flex items-center justify-end gap-2">{row.right}</span>
        </div>
      ))}
    </div>
  )
}

/** Change per row, from a middle line: to the right is more than before, to the left is less. */
export function ChangeBars({ rows }: { rows: { key: string; label: string; change: number | null }[] }) {
  const most = Math.max(1, ...rows.map(row => Math.abs(row.change ?? 0)))
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-[13px]">
      {rows.map(({ key, label, change }) => (
        <div key={key} className="contents" data-change={key}>
          <span className="truncate">{label}</span>
          <div className="relative h-[18px]">
            <i aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-chart-axis" />
            {change != null && change !== 0 && (
              <span
                title={`${label}: ${change > 0 ? '+' : '−'}${Math.abs(change)}%`} style={{ width: `${(Math.abs(change) / most) * 47}%` }}
                className={`absolute inset-y-0 ${change > 0 ? 'left-1/2 rounded-r-[4px]' : 'right-1/2 rounded-l-[4px]'} ${BG[toneOf(change)]}`}
              />
            )}
          </div>
          <Delta value={change} />
        </div>
      ))}
    </div>
  )
}

const heatOf = (value: number | null) => {
  const share = value ?? 0
  if (share >= 80) return 'bg-heat-5 text-surface'
  return share >= 55 ? 'bg-heat-4' : share >= 35 ? 'bg-heat-3' : share >= 15 ? 'bg-heat-2' : 'bg-heat-1'
}

/** A grid of percentages, darker where more; the number is written in every cell. */
export function Heat({ columns, rows }: { columns: string[]; rows: { key: string; label: string; cells: { value: number | null; tip: string }[] }[] }) {
  return (
    <div className="grid items-center gap-0.5 text-[12.5px]" style={{ gridTemplateColumns: `minmax(0,6.5rem) repeat(${columns.length}, minmax(0, 1fr))` }}>
      <span />
      {columns.map(column => <span key={column} className="text-center text-muted">{column}</span>)}
      {rows.map(row => (
        <div key={row.key} className="contents">
          <span className="truncate" title={row.label}>{row.label}</span>
          {row.cells.map(({ value, tip }, i) => (
            <span key={columns[i]} title={tip} className={`flex h-8 items-center justify-center rounded-[3px] ${heatOf(value)}`}>{value == null ? '—' : `${value}%`}</span>
          ))}
        </div>
      ))}
    </div>
  )
}
