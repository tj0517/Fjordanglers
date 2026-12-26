/** What the tests of the production build share (FA-A.43): signing in, the road to the database, and its calls. */
import type { Page } from '@playwright/test'

const DATABASE = process.env.E2E_SLOW_DATABASE_URL!

export interface Call { path: string; query: string; method: string; from: number; to: number }

export const setRoad = async (ms: number) => { await fetch(`${DATABASE}/__slow?ms=${ms}`, { method: 'POST' }) }
export const forgetCalls = async () => { await fetch(`${DATABASE}/__calls`, { method: 'DELETE' }) }
export const readCalls = async (): Promise<Call[]> => (await fetch(`${DATABASE}/__calls`)).json()

/** Passwords: the comment block of supabase/seed.sql. */
const PASSWORDS = { 'admin@seed.test': 'seed-admin-password-2026', 'staff@seed.test': 'seed-staff-password-2026' }

export async function signIn(page: Page, email: string, password = PASSWORDS[email as keyof typeof PASSWORDS]) {
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
  await page.waitForLoadState('networkidle')
}

/** The longest row of calls of which each began only after the one before it had ended. */
export function chainOf(calls: Call[]): Call[] {
  const chain: Call[] = []
  for (const call of [...calls].sort((a, b) => a.to - b.to)) {
    if (chain.length === 0 || call.from >= chain[chain.length - 1].to) chain.push(call)
  }
  return chain
}

/**
 * Clicks and returns after how many milliseconds something new stood on the screen: a skeleton, or the
 * screen whose path in the top bar ends with `there`. Measured inside the page, from the click itself to the first frame that shows it.
 */
export async function reactionTo(page: Page, click: () => Promise<void>, there: string): Promise<{ ms: number; what: string }> {
  await page.evaluate((title) => {
    const seen = (el: Element | null) => el != null && (el as HTMLElement).checkVisibility()
    const crumbs = () => [...document.querySelectorAll('nav[aria-label="Breadcrumb"] [aria-current="page"]')]
    const reaction = new Promise((resolve) => {
      document.addEventListener('click', () => {
        const from = performance.now()
        const look = () => {
          const what = seen(document.querySelector('[data-skeleton]')) ? 'skeleton' : crumbs().some(el => seen(el) && el.textContent === title) ? 'content' : null
          if (what != null) resolve({ ms: Math.round(performance.now() - from), what })
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }, { capture: true, once: true })
    })
    Object.assign(window, { reaction })
  }, there)
  await click()
  return page.evaluate(() => (window as unknown as { reaction: Promise<{ ms: number; what: string }> }).reaction)
}

/**
 * Watches this tab from now on, also over a reload, and says whether `text` was ever visible inside
 * `selector`, for however short a time: every frame is looked at.
 */
export async function watchFor(page: Page, selector: string, text = ''): Promise<() => Promise<boolean>> {
  const key = `seen ${selector} ${text}`
  const look = ({ selector, text, key }: Record<'selector' | 'text' | 'key', string>) => {
    const frame = () => {
      const there = [...document.querySelectorAll(selector)].some(el => (el as HTMLElement).checkVisibility() && (el as HTMLElement).innerText.includes(text))
      if (there) sessionStorage.setItem(key, 'yes')
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }
  await page.addInitScript(look, { selector, text, key })
  await page.evaluate(look, { selector, text, key })
  return () => page.evaluate(name => sessionStorage.getItem(name) === 'yes', key)
}
