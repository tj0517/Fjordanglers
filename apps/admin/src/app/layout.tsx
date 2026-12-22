import type { Metadata } from 'next'
import localFont from 'next/font/local'
import './globals.css'

const fraunces = localFont({
  src: './fonts/Fraunces-Variable.woff2',
  variable: '--font-fraunces',
  display: 'swap',
  weight: '100 900',
})

const dmSans = localFont({
  src: './fonts/DMSans-Variable.woff2',
  variable: '--font-dm-sans',
  display: 'swap',
  weight: '100 900',
})

// DM Sans comes in two files: the Latin one and the one with ą, ę, ł, ō (Latin Extended). The browser takes each letter from the first that has it.
const dmSansExt = localFont({
  src: './fonts/DMSans-Variable-LatinExt.woff2',
  variable: '--font-dm-sans-ext',
  display: 'swap',
  weight: '100 1000',
})

export const metadata: Metadata = { title: 'FjordAnglers Admin' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${dmSans.variable} ${dmSansExt.variable}`}>
      <body>{children}</body>
    </html>
  )
}
