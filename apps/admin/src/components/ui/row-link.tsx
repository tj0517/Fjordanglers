'use client'

import type { ComponentProps, MouseEvent } from 'react'

/**
 * A table row that opens its first link: a click anywhere in the row does what a click on the link does.
 *
 * The link is not stretched over the row. That needs `position: relative` on the `<tr>`, which Safari does
 * not always honour: every row's link then covers the whole table and each click opens the last row.
 */
export function RowLink({ className = '', ...props }: ComponentProps<'tr'>) {
  const linkFor = (event: MouseEvent<HTMLElement>) =>
    // What can be clicked itself (the link too) answers for itself, and so does an open form; marking text is not a click.
    (event.target as Element).closest('a, button, input, select, label, form') != null || window.getSelection()?.type === 'Range'
      ? null
      : event.currentTarget.querySelector('a')

  return (
    <tr
      {...props}
      className={`cursor-pointer ${className}`}
      onClick={(event) => {
        const link = linkFor(event)
        if (event.metaKey || event.ctrlKey || event.shiftKey) { if (link != null) window.open(link.href, '_blank', 'noopener') }
        else link?.click()
      }}
      // The middle button: a new tab, as on the link.
      onAuxClick={(event) => {
        const link = event.button === 1 ? linkFor(event) : null
        if (link != null) window.open(link.href, '_blank', 'noopener')
      }}
    />
  )
}
