import Image from 'next/image'
import { LoginForm } from '@/components/login-form'
import { safeNextPath } from '@/lib/safe-next'
import logo from './dark-logo.png'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#F3EDE4' }}>
      <header className="px-8 py-5">
        <Image src={logo} alt="FjordAnglers" className="h-8 w-auto" priority />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div
          style={{
            width: '100%',
            maxWidth: '440px',
            background: '#FDFAF7',
            border: '1px solid rgba(10,46,77,0.08)',
            borderRadius: '28px',
            boxShadow: '0 8px 40px rgba(4,12,22,0.1)',
            padding: '40px 36px',
          }}
        >
          <h1 className="f-display" style={{ color: '#0A2E4D', fontSize: '26px', fontWeight: 700, lineHeight: 1.2, marginBottom: '28px' }}>
            FjordAnglers Admin
          </h1>
          <LoginForm next={safeNextPath(next)} />
        </div>
      </main>
    </div>
  )
}
