import type { Metadata } from 'next'
import ForGuidesView from '@/components/for-guides/for-guides-view'
import { getRecentInquiryCount } from '@/lib/supabase/queries'
import { SITE_URL } from '@/lib/site'
import { FOR_GUIDES_HREF } from '@/lib/partner-links'

/**
 * /for-guides — for guides who want to work with FjordAnglers (docs/design/for-guides-2026-11).
 * Rendered outside the (public) layout because the page brings its own nav CTA ("Become a partner").
 * Regenerated daily, the same as the inquiry count it shows. A plain page, not a trip or a
 * destination: no TouristTrip / Place JSON-LD.
 */

export const revalidate = 86400

const TITLE = 'For fishing guides: you guide, we bring the anglers'
const DESCRIPTION =
  'Free to join. We find the clients, answer them, sell the trip and hand you a confirmed booking. You set your prices and fish.'
const CANONICAL = `${SITE_URL}${FOR_GUIDES_HREF}`

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: CANONICAL },
  openGraph: {
    url: CANONICAL,
    type: 'website',
    title: TITLE,
    description: DESCRIPTION,
    // Page-level openGraph replaces the layout's wholesale, so the default image is restated here.
    images: [{ url: '/brand/og-default.png', width: 1200, height: 630, alt: `${TITLE} | FjordAnglers` }],
  },
}

export default async function ForGuidesPage() {
  return <ForGuidesView inquiryCount={await getRecentInquiryCount()} />
}
