/**
 * Draws the invented screenshots of packages/db/src/testing/screens (FA-A.37) as a phone would show them:
 *   node apps/admin/e2e/make-screens.mjs
 * Run it again after a change in screens.ts or long-conversation.ts and commit the pictures.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import ts from 'typescript'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/db/src/testing/screens')
// Node 20 does not run TypeScript: the two files of data are turned into JavaScript here.
async function data(file) {
  const { outputText } = ts.transpileModule(readFileSync(join(OUT, file), 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}
const { NOT_A_CHAT, SCREENS } = await data('screens.ts')
const { LONG_CONTACT, LONG_SCREENS, longName } = await data('long-conversation.ts')
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const LOOKS = {
  whatsapp:  { page: '#efe7dc', head: '#f6f6f6', ink: '#111', us: '#d9fdd3', usInk: '#111', client: '#fff' },
  instagram: { page: '#fff', head: '#fff', ink: '#111', us: '#5b51d8', usInk: '#fff', client: '#efefef' },
  sms:       { page: '#fff', head: '#f6f6f6', ink: '#111', us: '#34c759', usInk: '#fff', client: '#e9e9eb' },
}
/** As WhatsApp sets a full screen: the time in the last line of the bubble, little air between them. */
const DENSE = 'main { padding: 4px 10px } .row { margin: 3px 0 } .bubble { max-width: 82%; padding: 5px 9px; border-radius: 10px; line-height: 1.28 } time { float: right; margin: 5px 0 0 10px } .day { margin: 5px 0 } .photo { width: 150px; height: 64px } footer { padding: 9px 18px 14px }'
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

function dayLine(channel, { shown, day, month, weekday }, time) {
  const words = { today: 'Today', yesterday: 'Yesterday', weekday: weekday && weekday[0].toUpperCase() + weekday.slice(1), date: `${day} ${MONTHS[month - 1]}` }[shown]
  if (words == null) return ''
  return `<p class="day"><span>${channel === 'instagram' && time ? `${words} AT ${time}` : words}</span></p>`
}

function bubble(channel, { from, text, time, cut_off }) {
  const body = text
    .replace('[photo]', '\u0000').replace('[voice message]', '\u0001')
  const html = escape(body)
    .replace('\u0000', '<span class="photo"></span>').replace('\u0001', '<span class="voice">&#9654; ı|ıı|ı|ıı|ı|ı 0:14</span>').trim()
  return `<div class="row ${from}"><div class="bubble${cut_off ? ' cut' : ''}">${html}${channel === 'instagram' ? '' : `<time>${time}</time>`}</div></div>`
}

function page({ mark, channel, title, sub, messages, dense = false }) {
  const look = LOOKS[channel]
  let last = null
  const rows = messages.map(m => {
    const key = JSON.stringify([m.day, channel === 'instagram' ? m.time ?? last?.[1] : null])
    const line = last?.[0] === key ? '' : dayLine(channel, m.day, m.time)
    last = [key, m.time ?? last?.[1]]
    return line + bubble(channel, m)
  }).join('')
  const cutTop = messages[0].cut_off
  return `<style>
    * { box-sizing: border-box; margin: 0 } body { width: 390px; height: 844px; overflow: hidden; font: 16px/1.35 system-ui, sans-serif; background: ${look.page}; color: ${look.ink} }
    .mark { position: absolute; left: 0; top: 0; width: 22px; height: 22px; background: rgb(${(mark ?? []).join(',')}) }
    .bar { height: 44px; padding: 12px 24px 0 34px; font-weight: 600; display: flex; justify-content: space-between; background: ${look.head} }
    header { position: relative; z-index: 1; padding: 6px 16px 12px; background: ${look.head}; border-bottom: 1px solid #ddd } header b { font-size: 18px; display: block } header small { color: #666; font-size: 13px }
    main { padding: 12px; ${cutTop ? 'margin-top: -26px' : ''} } .day { text-align: center; margin: 14px 0 8px; font-size: 13px; color: #555 } .day span { background: rgba(255,255,255,.8); padding: 3px 10px; border-radius: 8px }
    .row { display: flex; margin: 5px 0 } .us { justify-content: flex-end } .bubble { max-width: 78%; padding: 8px 11px; border-radius: 16px; background: ${look.client}; white-space: pre-line }
    .us .bubble { background: ${look.us}; color: ${look.usInk} } time { display: block; text-align: right; font-size: 11px; opacity: .65 }
    .photo { display: block; width: 220px; height: 130px; border-radius: 10px; margin-bottom: 6px; background: linear-gradient(#9cc7e8 55%, #4d7a55 55%) } .voice { white-space: nowrap }
    footer { position: absolute; bottom: 0; width: 390px; padding: 14px 18px 26px; color: #888; background: ${look.head}; border-top: 1px solid #ddd }
    ${dense ? DENSE : ''}
  </style>${mark == null ? '' : '<div class="mark"></div>'}${title == null ? '' : `<div class="bar"><span>9:41</span><span>5G 80%</span></div>
  <header><b>${escape(title)}</b><small>${escape(sub)}</small></header>`}<main>${rows}</main><footer>Message…</footer>`
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
const tab = await context.newPage()
for (const [name, screen] of Object.entries(SCREENS)) {
  await tab.setContent(page(screen))
  await tab.screenshot({ path: join(OUT, `${name}.png`) })
}
await tab.setContent('<style>body{margin:0;width:390px;height:844px;background:linear-gradient(#cfe4f3 60%,#3f6b4a 60%)}</style>')
await tab.screenshot({ path: join(OUT, `${NOT_A_CHAT}.png`) })

// The long conversation, as the browser sends ten screenshots: JPEG, each at most a tenth of 4 MB
// (apps/admin/src/lib/shrink-screenshots.ts).
for (const [i, messages] of LONG_SCREENS.entries()) {
  await tab.setContent(page({ channel: 'whatsapp', dense: true, ...LONG_CONTACT, messages: messages.map(m => ({ ...m, day: { shown: 'date', day: m.day, month: 12 } })) }))
  const [end, edge] = await tab.evaluate(() => [[...document.querySelectorAll('.bubble')].at(-1).getBoundingClientRect().bottom, document.querySelector('footer').getBoundingClientRect().top])
  if (end > edge) throw new Error(`${longName(i)}: the last message is ${Math.ceil(end - edge)} px under the edge`)
  const png = (await tab.screenshot()).toString('base64')
  const jpeg = Buffer.from(await tab.evaluate(async data => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height })
    canvas.getContext('2d').drawImage(picture, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
  }, png), 'base64')
  if (jpeg.length > 400_000) throw new Error(`${longName(i)}: ${jpeg.length} bytes`)
  writeFileSync(join(OUT, `${longName(i)}.jpg`), jpeg)
}
await browser.close()
