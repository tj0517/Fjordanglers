import type { ReactNode } from 'react'
import { getPanelAccess } from './auth'

/**
 * Every page of the panel is exported through this: nothing in `render` runs — no query, no
 * markup — unless the caller is an admin. Why the layout is not enough: see getPanelAccess.
 */
export function adminPage<Props>(render: (props: Props) => ReactNode | Promise<ReactNode>) {
  return async function AdminPage(props: Props): Promise<ReactNode> {
    const access = await getPanelAccess()
    return access.kind === 'admin' ? render(props) : null
  }
}
