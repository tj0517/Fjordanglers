import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { Screen } from '@/components/screens'
import { SectionNoAccess } from '@/components/section-no-access'
import { ownerCaller, staffCaller } from './auth'
import { DATA_VERSION_COOKIE } from './data-version'

/**
 * Every page of the panel is exported through staffPage() or ownerPage(): nothing in `render` runs —
 * no query, no markup — unless the caller may see the page. The layout is not enough, because Next
 * does not run a page inside it. `render` gets the signed-in person's id, to pass on as the actor.
 *
 * What it draws goes to the frame as one screen, which the browser may show again for a moment
 * (components/screens.tsx, FA-A.43). Someone who may not see the page gets nothing, and the frame then
 * drops what it kept.
 */
type Render<Props> = (props: Props, caller: { userId: string }) => ReactNode | Promise<ReactNode>

export function staffPage<Props>(render: Render<Props>) {
  return async function StaffPage(props: Props): Promise<ReactNode> {
    const caller = await staffCaller()
    return caller == null ? null : screen(render(props, caller))
  }
}

export function ownerPage<Props>(render: Render<Props>) {
  return async function OwnerPage(props: Props): Promise<ReactNode> {
    const owner = await ownerCaller()
    if (owner != null) return screen(render(props, owner))
    // Staff get the menu from the layout, so the page says it; for anyone else the layout does.
    return (await staffCaller()) == null ? null : screen(<SectionNoAccess />)
  }
}

async function screen(content: ReactNode | Promise<ReactNode>): Promise<ReactNode> {
  const drawnAt = (await cookies()).getAll().find(({ name }) => name === DATA_VERSION_COOKIE)?.value ?? ''
  return <Screen id={randomUUID()} drawnAt={drawnAt}>{await content}</Screen>
}
