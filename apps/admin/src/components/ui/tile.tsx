import type { ReactNode } from 'react'

/** One number with its name; `children` is what stands under it (a change, a small chart). */
export function Tile({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-surface p-3.5" data-tile={label}>
      <span className="text-[12.5px] text-muted">{label}</span>
      <b className="text-[22px] font-semibold leading-[1.3] [font-variant-numeric:normal]">{value}</b>
      {children}
    </div>
  )
}
