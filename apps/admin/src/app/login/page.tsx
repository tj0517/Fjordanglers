import Image from 'next/image'
import { LoginForm } from '@/components/login-form'
import { CARD } from '@/components/ui/controls'
import { safeNextPath } from '@/lib/safe-next'
import logo from './dark-logo.png'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background p-4">
      <Image src={logo} alt="FjordAnglers" className="h-8 w-auto" priority />
      <div className={`flex w-full max-w-[380px] flex-col gap-4 p-6 ${CARD}`}>
        <h1 className="text-[22px] font-semibold leading-[1.3] tracking-[-0.01em] text-primary lg:text-2xl">FjordAnglers Admin</h1>
        <LoginForm next={safeNextPath(next)} />
      </div>
    </main>
  )
}
