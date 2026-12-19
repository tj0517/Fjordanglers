import type { ReactNode } from 'react'
import { SectionNoAccess } from '@/components/section-no-access'
import { ownerCaller, staffCaller } from './auth'

/**
 * Every page of the panel is exported through staffPage() or ownerPage(): nothing in `render` runs —
 * no query, no markup — unless the caller may see the page. The layout is not enough, because Next
 * does not run a page inside it. `render` gets the signed-in person's id, to pass on as the actor.
 */
type Render<Props> = (props: Props, caller: { userId: string }) => ReactNode | Promise<ReactNode>

export function staffPage<Props>(render: Render<Props>) {
  return async function StaffPage(props: Props): Promise<ReactNode> {
    const caller = await staffCaller()
    return caller == null ? null : render(props, caller)
  }
}

export function ownerPage<Props>(render: Render<Props>) {
  return async function OwnerPage(props: Props): Promise<ReactNode> {
    const owner = await ownerCaller()
    if (owner != null) return render(props, owner)
    // Staff get the menu from the layout, so the page says it; for anyone else the layout does.
    return (await staffCaller()) == null ? null : <SectionNoAccess />
  }
}
