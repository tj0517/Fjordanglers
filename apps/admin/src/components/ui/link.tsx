'use client'

import type { ComponentProps } from 'react'
import NextLink from 'next/link'
import { useGo } from '@/components/screens'

type Props = Omit<ComponentProps<typeof NextLink>, 'href' | 'onNavigate' | 'prefetch'> & { href: string }

/**
 * Every link inside the panel (FA-A.43): the screen changes at the click, see components/screens.tsx. A new
 * tab, a middle click and an address outside the panel work as with any link. Nothing is fetched ahead:
 * each such read would check the person and read the database for a screen that may never be opened.
 */
export function Link({ href, scroll, replace, ...props }: Props) {
  const go = useGo()
  return (
    <NextLink
      {...props} data-panel-link="" href={href} scroll={scroll} replace={replace} prefetch={false}
      onNavigate={go == null ? undefined : (event) => { event.preventDefault(); go(href, { scroll, replace }) }}
    />
  )
}
