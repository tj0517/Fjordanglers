import type { ComponentProps } from 'react'

/** A table with thin lines. It scrolls sideways inside its own frame, never the page. */
export function Table({ className = '', ...props }: ComponentProps<'table'>) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface">
      <table {...props} className={`w-full border-separate border-spacing-0 text-[13.5px] text-primary [&_tbody_tr:last-child>*]:border-b-0 ${className}`} />
    </div>
  )
}

export const TH = 'h-[34px] whitespace-nowrap border-b border-line bg-background px-4 text-left text-xs font-medium text-muted'
export const TD = 'border-b border-line-soft px-4 py-2.5 text-left align-top'
/** The first cell of a row, when it names the row. */
export const ROW_HEAD = `${TD} font-semibold`
export const RIGHT = 'text-right'

/** The same rows as a list, for a phone or for rows that are not a grid. */
export const ROWS = 'divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface text-[13.5px]'
export const ROW = 'flex min-w-0 flex-col gap-1 px-4 py-3'
