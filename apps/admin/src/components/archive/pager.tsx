import { Link } from '@/components/ui/link'
import { buttonClass } from '@/components/ui/controls'

export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages < 2) return null
  return (
    <nav aria-label="Pages of the list" className="flex items-center gap-3 text-xs text-muted">
      {page > 1 && <Link href={href(page - 1)} scroll={false} className={buttonClass()}>Previous</Link>}
      {page} of {pages}
      {page < pages && <Link href={href(page + 1)} scroll={false} className={buttonClass()}>Next</Link>}
    </nav>
  )
}
