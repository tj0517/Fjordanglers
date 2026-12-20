/**
 * Renders every FA e-mail with example data to files, and optionally screenshots them (FA-7.19).
 *
 *   EMAIL_OUT=<dir> [EMAIL_ASSET_BASE=http://localhost:3000] [EMAIL_SHOTS=<dir>] pnpm --filter @fa/web emails:export
 *
 * EMAIL_OUT         <name>.html and <name>.txt per mail, plus index.html listing them all
 * EMAIL_ASSET_BASE  where the images are loaded from (default: the public site)
 * EMAIL_SHOTS       also save <name>-600.png and <name>-375.png there (needs `playwright install chromium`)
 *
 * Run through vitest (its own config next to this file): the repo has no other runner for TSX, and
 * this way the mails are built by the same code, with the same module aliases, as in the tests.
 */
import { it } from 'vitest'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { render } from '@react-email/components'
import { textToHtml } from '@fa/core/channels/email-letter'
import { buildAllSamples } from '../../src/emails/samples'

const setting = (name: string): string | undefined => process.env[name]?.trim() || undefined

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const LETTER = `Hi William,

Good news: Jon has the 12th to the 15th of August free, and the river should be in great shape by then.

The price for two anglers is in the offer here: https://www.fjordanglers.com/offers/example

Best,
Tymon`

async function main() {
  const out = setting('EMAIL_OUT')
  if (out == null) throw new Error('EMAIL_OUT=<dir> is required')
  const assetBase = setting('EMAIL_ASSET_BASE')
  const shots = setting('EMAIL_SHOTS')
  await mkdir(out, { recursive: true })

  const mails: Array<{ name: string; subject: string; html: string; text: string }> = []
  for (const mail of buildAllSamples(assetBase)) {
    mails.push({ name: mail.name, subject: mail.subject, html: await render(mail.react), text: mail.text })
  }
  const letter = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:24px;background:#ffffff">${textToHtml(LETTER, { assetBase })}</body></html>`
  mails.push({ name: 'letter', subject: 'Re: Iceland, 12–15 August 2027: your inquiry is with us', html: letter, text: LETTER })

  for (const mail of mails) {
    await writeFile(path.join(out, `${mail.name}.html`), mail.html)
    await writeFile(path.join(out, `${mail.name}.txt`), `Subject: ${mail.subject}\n\n${mail.text}\n`)
  }
  await writeFile(path.join(out, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>FA e-mails</title></head>
<body style="font-family:Arial,sans-serif;margin:24px;background:#eee;color:#0A2E4D">
<h1>FA e-mails — example data</h1>
${mails.map(mail => `<h2 id="${mail.name}" style="margin:40px 0 4px">${mail.name}</h2>
<p style="margin:0 0 10px">Subject: <b>${esc(mail.subject)}</b> · <a href="${mail.name}.html">open alone</a> · <a href="${mail.name}.txt">plain text</a></p>
<iframe src="${mail.name}.html" style="width:640px;height:900px;border:1px solid #ccc;background:#fff"></iframe>
<iframe src="${mail.name}.html" style="width:375px;height:900px;border:1px solid #ccc;background:#fff;margin-left:16px"></iframe>`).join('\n')}
</body></html>`)
  console.log(`${mails.length} mails written to ${out}`)

  if (shots != null) {
    await mkdir(shots, { recursive: true })
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch()
    for (const width of [600, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 })
      for (const mail of mails) {
        await page.goto(pathToFileURL(path.resolve(out, `${mail.name}.html`)).href, { waitUntil: 'networkidle' })
        await page.screenshot({ path: path.join(shots, `${mail.name}-${width}.png`), fullPage: true })
      }
      await page.close()
    }
    await browser.close()
    console.log(`screenshots written to ${shots}`)
  }
}

it('exports every e-mail', main, 300_000)
