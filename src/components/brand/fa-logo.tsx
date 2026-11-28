import Image from 'next/image'
import Link from 'next/link'

/**
 * The FjordAnglers logo (`public/brand/dark-logo.png`, 1350×264 — the one on /reset-password), for the
 * guide panel and the guide's link pages (FA-M.14). With `href` it is a link, otherwise a plain image.
 */
export function FaLogo({ href, height = 28, onClick }: { href?: string; height?: number; onClick?: () => void }) {
  const img = (
    <Image src="/brand/dark-logo.png" alt="FjordAnglers" width={Math.round(height * 1350 / 264)} height={height}
      priority style={{ height, width: 'auto' }} data-testid="fa-logo" />
  )
  if (href == null) return img
  return <Link href={href} onClick={onClick} className="inline-flex flex-shrink-0">{img}</Link>
}
