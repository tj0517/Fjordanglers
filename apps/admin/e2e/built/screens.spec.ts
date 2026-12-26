/**
 * The panel answers at once (FA-A.43): a production build of it, with a database that is 400 ms away. What
 * stands on the screen after a click, after going back, after a change, and after signing out.
 */
import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry } from '@fa/db/testing/inquiries'
import { createRoleTestUser } from '@fa/db/testing/role-user'
import { GROUPS, SECTIONS } from '../../src/lib/sections'
import { forgetCalls, reactionTo, readCalls, setRoad, signIn, watchFor } from './measure'

const ROAD = 400
const AT_ONCE = 200

const db = createServiceClient()
let cleanUp: (() => PromiseLike<unknown>)[] = []
test.afterEach(async () => {
  await setRoad(0)
  for (const undo of cleanUp) await undo()
  cleanUp = []
})

/** In "Active": a client who wrote yesterday, answered since, so nothing waits. */
async function make(over: TestInquiry = {}) {
  const name = `Ann ${randomUUID().slice(0, 8)}`
  const { ids: [id], remove } = await createTestInquiries([{ ...over, row: { angler_name: name, status: 'qualifying', message: 'Two of us?', ...over.row } }])
  cleanUp.push(remove)
  return { id, name }
}
const row = (page: Page, id: string) => page.locator(`[data-inquiry="${id}"]`)
const menu = (page: Page, label: string) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: new RegExp(`^${label}( \\(\\d+\\))?$`) })
const skeleton = (page: Page) => page.locator('[data-skeleton]')
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: new RegExp(`^${name}`) })
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name or e-mail' })

async function openPanel(page: Page, address: string, who = 'admin@seed.test') {
  await page.goto('/login')
  await signIn(page, who)
  await page.goto(address)
  await page.waitForLoadState('networkidle')
}
/** The list with only this client on it, the way a person gets there: typed into the search. */
async function openList(page: Page, name: string, who?: string) {
  await openPanel(page, '/inquiries?tab=active', who)
  await search(page).fill(name)
}
const settled = async (page: Page) => { await expect(skeleton(page)).toHaveCount(0); await page.waitForLoadState('networkidle') }

test.describe('a click answers at once', () => {
  test('every item of the menu', async ({ page }) => {
    await openPanel(page, '/today')
    for (const group of Object.values(GROUPS)) await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: group, exact: true }).click()
    await setRoad(ROAD)
    const slow: string[] = []
    for (const { label } of [...SECTIONS.slice(1), SECTIONS[0]]) {
      const { ms, what } = await reactionTo(page, () => menu(page, label).click(), label)
      if (ms > AT_ONCE) slow.push(`${label}: ${ms} ms (${what})`)
      await expect(menu(page, label)).toHaveAttribute('aria-current', 'page')
    }
    expect(slow).toEqual([])
    // And the last one does arrive.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today')
  })

  test('a page inside the section Pages, whose editor the old panel shares', async ({ page }) => {
    const { data: [{ page_id: id }] } = await db.from('landing_sections').select('page_id').limit(1).throwOnError()
    await openPanel(page, '/pages/shared')
    await setRoad(ROAD)
    for (const link of [`a[href="/pages/${id}"]`, `a[href^="/pages/${id}/sections/"]`]) {
      const from = page.url()
      const { ms, what } = await reactionTo(page, () => page.getByRole('main').locator(link).first().click(), '')
      expect(ms).toBeLessThan(AT_ONCE)
      expect(what).toBe('skeleton')
      await expect(page).not.toHaveURL(from)
      await settled(page)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    }
  })

  test('a client on the list, and a tab of the card; the head stays while the tab changes', async ({ page }) => {
    const { id, name } = await make()
    await openList(page, name)
    await setRoad(ROAD)
    const card = await reactionTo(page, () => row(page, id).getByRole('link').first().click(), name)
    expect(card.ms).toBeLessThan(AT_ONCE)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    for (const key of ['Offer', 'History']) {
      const { ms, what } = await reactionTo(page, () => tab(page, key).click(), '')
      expect(ms).toBeLessThan(AT_ONCE)
      expect(what).toBe('skeleton')
      await expect(tab(page, key)).toHaveAttribute('aria-current', 'page')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
      await expect(skeleton(page)).toHaveCount(0)
    }
    // Seen a moment ago: there at once, without a skeleton.
    await tab(page, 'Conversation').click()
    await expect(page.getByRole('region', { name: 'Conversation' })).toBeVisible({ timeout: AT_ONCE })
  })
})

test.describe('going back', () => {
  test('the list is there without a skeleton, what was typed stays, and a message that came meanwhile appears by itself', async ({ page }) => {
    const { id, name } = await make({ messages: [{ who: 'client', body: 'The first message', at: new Date(Date.now() - 86_400_000).toISOString() }] })
    await openList(page, name)
    await setRoad(ROAD)
    await row(page, id).getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await db.from('messages').insert({ inquiry_id: id, channel: 'email', direction: 'inbound', counterpart: 'angler', status: 'received', body: 'Meanwhile this came' }).throwOnError()

    for (const back of [() => page.goBack({ waitUntil: 'commit' }), () => page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click()]) {
      await back()
      await expect(row(page, id)).toBeVisible({ timeout: AT_ONCE })
      await expect(skeleton(page)).toHaveCount(0)
      await expect(search(page)).toHaveValue(name)
      await expect(tab(page, 'Active')).toHaveAttribute('aria-current', 'page')
      // Typing goes on while the answer is on its way.
      await search(page).press('End')
      await search(page).press('Backspace')
      await expect(row(page, id)).toContainText('Meanwhile this came')
      await expect(search(page)).toHaveValue(name.slice(0, -1))
      await expect(search(page)).toBeFocused()
      await search(page).fill(name)
      await settled(page)
      await row(page, id).getByRole('link').first().click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
      await settled(page)
    }
  })

  test('an opened card is read once, and its dot is out on the list', async ({ page }) => {
    // Unread only what came after this account opened the list for the first time.
    await openPanel(page, '/inquiries')
    const { id, name } = await make({ messages: [{ who: 'client', body: 'New to you', at: new Date().toISOString() }] })
    await page.goto('/inquiries?tab=active')
    await search(page).fill(name)
    await expect(row(page, id).getByRole('img', { name: 'Unread' })).toBeVisible()
    await forgetCalls()
    await row(page, id).getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await page.waitForLoadState('networkidle')
    await expect.poll(async () => (await db.from('inquiry_read_marks').select('user_id').eq('inquiry_id', id)).data?.length).toBe(1)
    await page.waitForLoadState('networkidle')
    const conversation = (await readCalls()).filter(c => c.path.endsWith('/rest/v1/messages') && c.query.includes(id))
    expect(conversation).toHaveLength(1)

    await setRoad(ROAD)
    await page.goBack({ waitUntil: 'commit' })
    await expect(row(page, id)).toBeVisible({ timeout: AT_ONCE })
    await expect(row(page, id).getByRole('img', { name: 'Unread' })).toHaveCount(0)
    await settled(page)
    await expect(row(page, id).getByRole('img', { name: 'Unread' })).toHaveCount(0)
  })
})

test.describe('after a change of one\'s own the state before it is shown nowhere', () => {
  const toTheCard = async (page: Page, id: string, name: string) => {
    await row(page, id).getByRole('link').first().click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await settled(page)
  }

  test('a new phase: on the list, by the link and by Back', async ({ page }) => {
    const { id, name } = await make()
    await openList(page, name)
    await expect(row(page, id)).toContainText('Collecting info')
    await setRoad(ROAD)
    await toTheCard(page, id, name)
    const phase = page.getByLabel('Phase:')
    await phase.selectOption('waiting_guide')
    await expect(phase).toHaveValue('waiting_guide')
    await expect(phase).toBeEnabled()
    const old = await watchFor(page, `[data-inquiry="${id}"]`, 'Collecting info')
    await page.goBack({ waitUntil: 'commit' })
    await expect(row(page, id)).toBeVisible()
    await settled(page)
    await toTheCard(page, id, name)
    await expect(phase).toHaveValue('waiting_guide')
    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Inquiries' }).click()
    await expect(row(page, id)).toBeVisible()
    await settled(page)
    expect(await old()).toBe(false)
  })

  test('a sent message: on the list and on the card', async ({ page }) => {
    const { id, name } = await make({ messages: [{ who: 'client', body: 'What did they ask', at: new Date(Date.now() - 86_400_000).toISOString() }] })
    await openList(page, name)
    await expect(row(page, id)).toContainText('What did they ask')
    await setRoad(ROAD)
    await toTheCard(page, id, name)
    const reply = page.getByRole('region', { name: 'Reply' })
    await reply.getByRole('textbox', { name: 'Message' }).fill('This is what we answered')
    await reply.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('This is what we answered')
    const old = await watchFor(page, `[data-inquiry="${id}"]`, 'What did they ask')
    await settled(page)
    await forgetCalls()
    await page.goBack({ waitUntil: 'commit' })
    await expect(row(page, id)).toContainText('This is what we answered')
    await settled(page)
    // Asked for once, and not as a whole new page.
    expect((await readCalls()).filter(c => c.path.endsWith('/inquiry_read_starts') && c.method === 'GET')).toHaveLength(1)
    await row(page, id).getByRole('link').first().click()
    await expect(page.getByRole('region', { name: 'Conversation' })).toContainText('This is what we answered', { timeout: AT_ONCE + 100 })
    expect(await old()).toBe(false)
  })

  test('a message still being sent when the person goes back: once it has gone, the list has it and only it', async ({ page }) => {
    const { id, name } = await make({ messages: [{ who: 'client', body: 'What did they ask', at: new Date(Date.now() - 86_400_000).toISOString() }] })
    await openList(page, name)
    await setRoad(ROAD)
    await toTheCard(page, id, name)
    const reply = page.getByRole('region', { name: 'Reply' })
    await reply.getByRole('textbox', { name: 'Message' }).fill('This is what we answered')
    await reply.getByRole('button', { name: 'Send' }).click()
    await page.waitForTimeout(100)
    const version = (await page.context().cookies()).find(c => c.name === 'fa_data_version')?.value
    await page.goBack({ waitUntil: 'commit' })
    await expect(row(page, id)).toBeVisible({ timeout: AT_ONCE })
    await expect.poll(async () => (await page.context().cookies()).find(c => c.name === 'fa_data_version')?.value).not.toBe(version)
    // A tenth of a second to notice.
    await page.waitForTimeout(100)
    const old = await watchFor(page, `[data-inquiry="${id}"]`, 'What did they ask')
    await expect(row(page, id)).toContainText('This is what we answered')
    expect(await old()).toBe(false)
  })

  test('a deleted inquiry: not on the list, not after Back', async ({ page }) => {
    const { id, name } = await make()
    await openList(page, name)
    await expect(row(page, id)).toBeVisible()
    await setRoad(ROAD)
    await toTheCard(page, id, name)
    const gone = await watchFor(page, `[data-inquiry="${id}"]`)
    const form = page.getByRole('region', { name: 'Delete inquiry' })
    await form.getByRole('button', { name: 'Delete inquiry' }).click()
    await form.getByLabel(/Type the client/).fill(name)
    await form.getByRole('button', { name: 'Delete for good' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inquiries')
    await settled(page)
    // Back to where the card was: it is not found any more, and its content does not come back.
    const card = await watchFor(page, 'h1', name)
    await page.goBack({ waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not found')
    await settled(page)
    await page.goBack({ waitUntil: 'commit' })
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inquiries')
    await settled(page)
    expect([await gone(), await card()]).toEqual([false, false])
  })
})

test.describe('after signing out', () => {
  /** Words that only the owner's screens and menu have. */
  const OWNERS = 'Finances'
  const logOut = async (page: Page) => {
    await page.getByRole('button', { name: 'Log out' }).click()
    await page.waitForURL('**/login')
  }
  const ownersPages = async (page: Page, id: string, name: string) => {
    await openPanel(page, '/finances')
    await menu(page, 'Numbers').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Numbers')
    await settled(page)
    await page.goto(`/inquiries/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await menu(page, 'Finances').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Finances')
    await settled(page)
  }

  test('RED: staff who sign in next see nothing of the owner\'s, nor after Back', async ({ page }) => {
    const { id, name } = await make()
    await ownersPages(page, id, name)
    await setRoad(ROAD)
    await logOut(page)
    const owners = await watchFor(page, 'body', OWNERS)
    await signIn(page, 'staff@seed.test')
    // Back over the sign-in page (it sends whoever is signed in to "Today") to the owner's last screen, and further.
    for (const steps of [-2, -1, -1]) {
      await page.evaluate(by => window.history.go(by), steps)
      await page.waitForTimeout(ROAD)
      await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Today')
      await settled(page)
      if (/finances|numbers/.test(page.url())) await expect(page.getByRole('main')).toContainText('No access')
    }
    expect(await owners()).toBe(false)
  })

  test('RED: a second tab that was open all the time shows none of its copies to the next person', async ({ page, context }) => {
    const { id, name } = await make()
    await ownersPages(page, id, name)
    await menu(page, 'Today').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today')
    await settled(page)
    const other = await context.newPage()
    await other.goto('/today')
    await logOut(other)
    await signIn(other, 'staff@seed.test')
    await setRoad(ROAD)
    const owners = await watchFor(page, 'main h1', OWNERS)
    await page.goBack({ waitUntil: 'commit' })
    await expect(page.getByRole('main')).toContainText('No access')
    expect(await owners()).toBe(false)
  })

  test('RED: a guide\'s account and a visitor without a session get no data', async ({ page, context }) => {
    const { id, name } = await make()
    await ownersPages(page, id, name)
    await logOut(page)
    const seen = await watchFor(page, 'body', name)
    for (let i = 0; i < 3; i++) {
      await page.goBack({ waitUntil: 'commit' }).catch(() => null)
      await page.waitForTimeout(500)
    }
    await page.goto(`/inquiries/${id}`)
    await expect(page).toHaveURL(/\/login/)
    const visitor = await context.request.get(`/inquiries/${id}`, { headers: { RSC: '1' }, maxRedirects: 0 })
    expect(await visitor.text()).not.toContain(name)

    const guide = await createRoleTestUser('guide')
    cleanUp.push(guide.remove)
    await page.goto('/login')
    await signIn(page, guide.email, guide.password)
    for (const address of [`/inquiries/${id}`, '/inquiries', '/finances']) {
      await page.goto(address)
      await page.waitForLoadState('networkidle')
      expect(await (await page.request.get(address, { headers: { RSC: '1' } })).text()).not.toContain(name)
    }
    expect(await seen()).toBe(false)
  })
})
