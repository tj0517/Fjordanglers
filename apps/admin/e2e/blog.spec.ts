/**
 * An article from the new panel to the public site and back (FA-A.39): a real browser signed in as staff,
 * both apps, the local database and storage. The site is a production build with its real cache.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import sharp from 'sharp'
import { createServiceClient } from '@fa/db/server'

const SITE = process.env.E2E_SITE_URL ?? ''
const db = createServiceClient()

/** Every kind of block an article can hold, and a script somebody pasted. */
const EVERY_BLOCK = `An opening with **bold**, *italic* and a [link on our site](/guides).

:::summary
- The first thing to know
- The second one
:::

## Rules first

:::warning
Never fish *without* a licence.
:::

:::info
The office opens at nine.
:::

:::stat{value="15 kg" label="per person"}
Counted at the border.
:::

::photo{src="/iceland.jpg" alt="A river in Iceland" caption="The river in May."}

::quote{text="Wait for the wind to drop." guide="Test Guide" region="North"}

## What it costs

| Licence | Price |
| --- | --- |
| Day | 30 EUR |
| Week | 90 EUR |

1. Buy it
2. Print it

<script>window.__pasted = true</script>
<img src="x" onerror="window.__pasted = true">

[A trap](javascript:window.__pasted=true)

## FAQ

### Do I need a boat?

No. The bank is **fine**.

### Is June too late?

No.
`

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email address').fill('staff@seed.test')
  await page.getByLabel('Password').fill('seed-staff-password-2026')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/today')
})

const made: string[] = []
test.afterEach(async () => {
  for (const slug of made.splice(0)) {
    const { data } = await db.from('blog_posts').delete().eq('slug', slug).select('id, image_url')
    for (const row of data ?? []) {
      await db.from('audit_log').delete().eq('record_id', row.id)
      const file = row.image_url?.split('/guide-photos/')[1]
      if (file != null) await db.storage.from('guide-photos').remove([file])
    }
  }
})

const preview = (page: Page) => page.frameLocator('iframe[title="Article preview"]')
const status = async (path: string) => (await fetch(`${SITE}${path}`, { cache: 'no-store' })).status
/**
 * The element as the browser holds it. Only what the browser itself writes two ways is evened out: a style
 * attribute sent by the server or set by a script, and React's empty comments. The page and the preview are
 * both drawn by the site, so even the addresses of pictures are compared as they are.
 */
const drawn = (at: Locator) => at.evaluate(root => {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue ?? ''
    if (!(node instanceof Element)) return ''
    const attributes = [...node.attributes].map(({ name, value }) => ` ${name}="${name === 'style' ? (node as HTMLElement).style.cssText : value}"`).sort()
    return `<${node.localName}${attributes.join('')}>${[...node.childNodes].map(walk).join('')}</${node.localName}>\n`
  }
  return walk(root)
})
const contents = (page: Page | ReturnType<typeof preview>) => page.locator('nav[aria-label="Table of contents"]').first().locator('a').allTextContents()

test('write, see it, publish, see the same on the site, withdraw', async ({ page, context }) => {
  const title = `Trout in May ${Date.now()}`
  const slug = title.toLowerCase().replaceAll(' ', '-')
  made.push(slug)

  // The site now keeps a 404 for this address, which the publication must take away. Asked here and not just
  // before it: the clock of WSL steps back by 1.5 s, and a page kept in that gap looks newer than the refresh.
  expect(await status(`/blog/${slug}`)).toBe(404)
  await page.goto('/blog')
  await page.getByRole('link', { name: 'New post' }).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await expect(page.getByLabel('Address')).toHaveValue(slug)
  await page.getByLabel('Article text').fill('## One\n\nFirst words')
  await expect(preview(page).getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(preview(page).locator('article')).toContainText('First words')
  // While typing, not after a save.
  await page.getByLabel('Article text').pressSequentially(' and more')
  await expect(preview(page).locator('article')).toContainText('First words and more')

  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await expect(page.getByText('Not published. Missing: SEO title, Meta description, Hero image, Image alt text.')).toBeVisible()
  await expect(page.getByText('Hero image is missing.')).toBeVisible()

  await page.getByLabel('SEO title').fill('Trout in May')
  await page.getByLabel('Meta description').fill('When the river wakes up.')
  await page.getByLabel('Image alt text').fill('A blue field')
  const file = page.getByLabel('Hero image: file')
  await file.setInputFiles({ name: 'river.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<html>not a photo</html>') })
  await expect(page.getByRole('group', { name: 'Hero image' }).getByText(/not a photo/)).toBeVisible()
  await file.setInputFiles({ name: 'river.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 900, height: 600, channels: 3, background: '#0A2E4D' } }).jpeg().toBuffer() })
  await expect(page.getByAltText('Photo now')).toBeVisible()
  await page.getByLabel('Article text').fill(EVERY_BLOCK)
  await expect(page.getByText('HTML in the text is not shown on the site')).toBeVisible()
  await expect(preview(page).locator('article')).toContainText('Is June too late?')
  // The pictures arrive although the panel stands at another address.
  for (const alt of ['A blue field', 'A river in Iceland']) {
    const picture = preview(page).getByAltText(alt)
    await picture.scrollIntoViewIfNeeded()
    await expect.poll(() => picture.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  // Only the article: no menu, no footer, no "More from the Journal".
  await expect(preview(page).locator('header, footer')).toHaveCount(0)
  await expect(preview(page).getByText('More from the Journal')).toHaveCount(0)

  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.waitForURL(/\/blog\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('button', { name: 'Unpublish' })).toBeVisible()
  await expect(page.getByLabel('Address')).toBeDisabled()

  const visitor = await context.newPage()
  await visitor.goto(`${SITE}/blog/${slug}`)
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(preview(page).locator('article')).toContainText('Is June too late?')
  expect(await contents(preview(page))).toEqual(['In short', 'Rules first', 'What it costs', 'FAQ'])
  expect(await contents(visitor)).toEqual(await contents(preview(page)))
  const body = 'article > div:first-child'
  expect(await drawn(visitor.locator(body).first())).toBe(await drawn(preview(page).locator(body).first()))
  for (const kind of ['script', '[onerror]', 'a[href^="javascript"]']) await expect(visitor.locator(`article ${kind}`)).toHaveCount(0)
  expect(await visitor.evaluate(() => '__pasted' in window)).toBe(false)
  await visitor.goto(`${SITE}/blog`)
  await expect(visitor.getByRole('link', { name: title })).toBeVisible()

  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Unpublish' }).click()
  await expect(page.getByText('Unpublished. The article is no longer on the site.')).toBeVisible()
  expect(await status(`/blog/${slug}`)).toBe(404)
  await visitor.reload()
  await expect(visitor.getByRole('link', { name: title })).toHaveCount(0)
})

test('leaving with unsaved changes asks first: a link, the browser\'s Back, and nothing to ask after a save', async ({ page }) => {
  const title = `Left behind ${Date.now()}`
  made.push(title.toLowerCase().replaceAll(' ', '-'))
  await page.goto('/blog')
  await page.getByRole('link', { name: 'New post' }).click()
  const field = page.getByLabel('Title', { exact: true })
  await field.fill(title)

  const asked: string[] = []
  let answer = false
  page.on('dialog', async dialog => { asked.push(dialog.message()); await (answer ? dialog.accept() : dialog.dismiss()) })
  await page.getByRole('link', { name: 'Reviews' }).click()
  await expect.poll(() => asked.length).toBe(1)
  await page.evaluate(() => history.back())
  await expect.poll(() => asked.length).toBe(2)
  await expect(page).toHaveURL(/\/blog\/new$/)
  await expect(field).toHaveValue(title)
  expect(asked).toEqual(Array(2).fill('You have unsaved changes. Leave without saving?'))

  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.waitForURL(/\/blog\/[0-9a-f-]{36}$/)
  await page.getByRole('link', { name: 'Reviews' }).click()
  await page.waitForURL('**/reviews')
  expect(asked).toHaveLength(2)

  await page.goto('/blog/new')
  await field.fill('Thrown away')
  answer = true
  await page.getByRole('link', { name: 'Reviews' }).click()
  await page.waitForURL('**/reviews')
  expect(asked).toHaveLength(3)
})

test('on a phone the editor has two tabs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/blog/new')
  await page.getByLabel('Title', { exact: true }).fill('On the go')
  await expect(page.locator('iframe[title="Article preview"]')).toBeHidden()
  await page.locator('[data-tab=preview]').click()
  await expect(preview(page).getByRole('heading', { level: 1, name: 'On the go' })).toBeVisible()
  await expect(page.getByLabel('Title', { exact: true })).toBeHidden()
  await page.locator('[data-tab=write]').click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('On the go')
})
