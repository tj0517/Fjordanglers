/**
 * A page built from sections (FA-7.01): hero from the page row, then each section through the
 * registry. Layout only — every word, photo and link comes from the data. An empty field is never
 * drawn: no element instead of a placeholder (PAGES.md).
 *
 * The section styles here are deliberately plain; the 3D style and the Iceland components are
 * FA-7.03 / FA-7.04+.
 *
 * `preview` (admin preview route only) adds a banner and marks hidden sections; the public route
 * never receives hidden ones.
 */
import Image from 'next/image'
import Link from 'next/link'
import { SiteNav } from '@/components/layout/nav'
import { SiteFooter } from '@/components/layout/footer'
import s from '@/components/site/grain.module.css'
import type { LandingBackground, LandingPage } from '@/lib/landing/page'
import { resolveSections } from './section-registry'

const BACKGROUND_CLASS: Record<LandingBackground, string> = {
  cream: 'bg-[#F3EDE4] text-[#0A2E4D]',
  grain: `${s.blur} ${s.iceland} text-white`,
  salmon_band: 'bg-[#E67E50] text-white',
}

function CtaLink({ href, label }: { href: string; label: string }) {
  const className = 'f-body inline-flex min-h-[48px] items-center rounded-xl bg-[#E67E50] px-6 text-[16px] font-bold text-white'
  // External links leave the site as plain anchors; site paths and anchors use the router.
  return href.startsWith('https://')
    ? <a href={href} className={className} rel="noopener">{label}</a>
    : <Link href={href} className={className}>{label}</Link>
}

export default function LandingPageView({ page, preview = false }: { page: LandingPage; preview?: boolean }) {
  const sections = resolveSections(page.sections, `${page.hubSlug}/${page.slug}`)

  return (
    <>
      <SiteNav />
      {preview && (
        // Fixed at the bottom: at the top it would sit under the fixed SiteNav.
        <div role="status" className="f-body fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0A2E4D] px-5 py-2.5 text-center text-[14px] font-semibold text-white shadow-lg">
          Admin preview{page.visible ? '' : ' — this page is hidden: the public gets a 404'}
        </div>
      )}
      <main className="bg-[#F3EDE4] text-[#0A2E4D]">
        <header className="mx-auto flex w-full flex-col gap-6 px-6 pb-12 pt-28" style={{ maxWidth: 1200 }}>
          <h1 className="f-display text-[40px] leading-[1.1] md:text-[52px]">{page.h1}</h1>
          {page.heroDescription != null && (
            <p className="f-body max-w-[720px] text-[18px] leading-relaxed">{page.heroDescription}</p>
          )}
          {page.cta != null && (
            <div>
              <CtaLink href={page.cta.href} label={page.cta.label} />
            </div>
          )}
          {page.heroGallery.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Photos">
              {page.heroGallery.map((photo, i) => (
                <li key={`${photo.path}-${i}`} className={`relative overflow-hidden rounded-xl ${i === 0 ? 'col-span-2 row-span-2 aspect-[4/3]' : 'aspect-square'}`}>
                  <Image
                    src={photo.url}
                    alt={photo.alt}
                    fill
                    priority={i === 0}
                    sizes={i === 0 ? '(min-width: 768px) 50vw, 100vw' : '(min-width: 768px) 25vw, 50vw'}
                    className="object-cover"
                    style={{ objectPosition: photo.focus }}
                  />
                </li>
              ))}
            </ul>
          )}
        </header>

        {sections.map(section => (
          <section
            key={section.id}
            data-section-type={section.type}
            className={`px-6 py-14 ${BACKGROUND_CLASS[section.background]}`}
          >
            {preview && !section.visible && (
              <p className="f-body mx-auto mb-4 w-fit rounded bg-[#0A2E4D] px-3 py-1 text-[12px] font-bold uppercase tracking-[0.1em] text-white">
                Hidden section
              </p>
            )}
            {section.node}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  )
}
