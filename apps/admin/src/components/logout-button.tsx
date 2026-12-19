'use client'

import { useFormStatus } from 'react-dom'
import { Loader2, LogOut } from 'lucide-react'
import { signOut } from '@/actions/auth'

export function LogoutButton({ className }: { className: string }) {
  return (
    <form action={signOut}>
      <Submit className={className} />
    </form>
  )
}

function Submit({ className }: { className: string }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit" disabled={pending} aria-busy={pending}
      className={`flex items-center gap-3 rounded-xl text-sm f-body cursor-pointer transition-colors disabled:cursor-progress disabled:opacity-60 ${className}`}
    >
      {pending
        ? <Loader2 size={14} strokeWidth={1.6} className="animate-spin flex-shrink-0" aria-hidden />
        : <LogOut size={14} strokeWidth={1.6} className="flex-shrink-0" aria-hidden />}
      {pending ? 'Logging out…' : 'Log out'}
    </button>
  )
}
