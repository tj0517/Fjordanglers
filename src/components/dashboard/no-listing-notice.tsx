import { signOut } from '@/actions/auth'
import { FaLogo } from '@/components/brand/fa-logo'
import { InviteLinkForm } from './invite-link-form'

/**
 * A guide account with no listing bound to it (e.g. a role set by hand, or a removed listing).
 * FA-M.14: the guide can paste the invite link FA sent them; it opens /invite/<code>, which links a
 * signed-in account (claimGuideInvite) — no new server action here.
 */
export function NoListingNotice() {
  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: '#F3EDE4' }}>
      <div className="w-full max-w-md text-center">
        <div className="flex justify-center mb-8"><FaLogo /></div>
        <h1 className="f-display text-2xl font-bold" style={{ color: '#0A2E4D' }}>
          Your account isn&apos;t linked to a guide listing yet
        </h1>
        <p className="f-body text-sm mt-3" style={{ color: 'rgba(10,46,77,0.6)' }}>
          FjordAnglers links guide accounts through a personal invite link. If you expected to see
          your assignments here, get in touch with us and we&apos;ll send you one.
        </p>
        <InviteLinkForm />
        <form action={signOut} className="mt-6">
          <button type="submit" className="f-body text-sm font-semibold underline" style={{ color: '#0A2E4D' }}>
            Log out
          </button>
        </form>
      </div>
    </div>
  )
}
