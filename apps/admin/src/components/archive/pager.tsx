import Link from 'next/link'
import { buttonClass } from '@/components/ui/controls'

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null
  return (
    <nav aria-label="Pages of the list" className="mt-3 flex items-center gap-3 text-xs f-body text-foreground/45">
      {page > 1 && <Link href={href(page - 1)} scroll={false} className={buttonClass()}>Previous</Link>}
      {page} of {pages}
      {page < pages && <Link href={href(page + 1)} scroll={false} className={buttonClass()}>Next</Link>}
    </nav>
  )
}
