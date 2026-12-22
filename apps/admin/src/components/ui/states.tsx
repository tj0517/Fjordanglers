import type { ReactNode } from 'react'
import { Crumbs, PageBody, type Crumb } from './page'

/** Nothing to show: the same dashed box in every section. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-card border border-dashed border-control bg-surface px-6 py-12 text-center" data-state="empty">
      <p className="font-semibold text-primary">{title}</p>
      {text != null && <p className="text-muted">{text}</p>}
      {action}
    </div>
  )
}

/** Something could not be read or saved, said where it happened. */
export function ErrorBox({ children }: { children: ReactNode }) {
  return <div role="alert" className="rounded-card border border-danger-line bg-danger-wash px-4 py-3 text-[13.5px] text-danger">{children}</div>
}

/** A screen that is only a message: "No access", "Not found". */
export function MessageScreen({ crumbs, title, text, action }: { crumbs: Crumb[]; title: string; text?: string; action?: ReactNode }) {
  return (
    <>
      <Crumbs trail={crumbs} />
      <PageBody>
        <div className="flex flex-col items-center gap-1.5 rounded-card border border-dashed border-control bg-surface px-6 py-12 text-center">
          <h1 className="font-semibold text-primary">{title}</h1>
          {text != null && <p className="text-muted">{text}</p>}
          {action}
        </div>
      </PageBody>
    </>
  )
}
