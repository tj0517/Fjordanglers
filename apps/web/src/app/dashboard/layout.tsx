import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { TermsGate } from '@/components/dashboard/terms-gate'
import { DashboardSidenav } from '@/components/dashboard/sidenav'
import { NoListingNotice } from '@/components/dashboard/no-listing-notice'
import { guideAppMetadata } from '@/lib/push/guide-app-metadata'

// FA-M.12: the guide panel is the installable app (manifest start_url = /dashboard).
export const metadata = guideAppMetadata

/**
 * Dashboard layout — server component.
 *
 * Flow:
 *   1. Auth check — redirect to /login if unauthenticated.
 *   2. Admin accounts → redirect to /admin; non-guide accounts → /.
 *   3. A guide account must already be bound to a guides row — bound only by redeeming an
 *      invite link (FA-M.08). The layout never creates a row: an account with role 'guide'
 *      and no listing sees a notice instead of the dashboard.
 *   4. Render normal sidebar + page content.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // ── No auth → send to login ───────────────────────────────────────────────
  if (user == null) {
    redirect('/login')
  }

  // ── Check profile role first (admin gets their own panel) ─────────────────
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role === 'admin') {
    redirect('/admin')
  }

  // ── Non-guide (angler) accounts don't belong here ────────────────────────
  if (profile?.role !== 'guide') {
    redirect('/')
  }

  // ── The guide's own listing ───────────────────────────────────────────────
  const { data: guide } = await supabase
    .from('guides')
    .select('id, full_name, avatar_url, terms_accepted_at, photo_marketing_consent')
    .eq('user_id', user.id)
    .maybeSingle()

  if (guide == null) {
    return <NoListingNotice />
  }

  // ── Normal dashboard layout ───────────────────────────────────────────────
  return (
    <div className="min-h-screen lg:flex" style={{ background: '#F3EDE4' }}>
      <DashboardSidenav
        guideName={guide.full_name ?? ''}
        avatarUrl={guide.avatar_url ?? null}
      />
      <main className="flex-1 min-w-0">
        {children}
      </main>
      <TermsGate
        termsAccepted={guide.terms_accepted_at != null}
        initialMarketingConsent={guide.photo_marketing_consent ?? false}
      />
    </div>
  )
}
