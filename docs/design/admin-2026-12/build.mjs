// Writes the .dc.html mockups of FA-A.32 next to this file: node docs/design/admin-2026-12/build.mjs [other folder/]
// One place for the frame and the shared parts, so every screen shows the same ones. All data is invented.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const HERE = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('./', import.meta.url)
const ICONS = new URL('../../../apps/admin/node_modules/lucide-react/dist/esm/icons/', import.meta.url)

const icon = (name, size = 16) => {
  const src = readFileSync(new URL(`${name}.js`, ICONS), 'utf8')
  const node = new Function(`return ${src.match(/__iconNode = (\[[\s\S]*?\]);\n/)[1]}`)()
  const tags = node.map(([t, { key: _, ...a }]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}></${t}>`).join('')
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${tags}</svg>`
}

const CSS = `
body{margin:0}
a{color:inherit;text-decoration:none}a:hover{color:#0A2E4D}
.app{box-sizing:border-box;display:flex;background:#F8FAFB;color:#0A2E4D;font:400 14px/1.45 'DM Sans',sans-serif;font-variant-numeric:tabular-nums}
.app *{box-sizing:border-box}
.app p,.app h1,.app h2,.app h3,.app ul{margin:0;padding:0}
.side{width:224px;flex:none;background:#0A2E4D;color:#B9C6D2;display:flex;flex-direction:column}
.brand{height:52px;display:flex;align-items:center;padding:0 16px;border-bottom:1px solid #1F4160}
.nav{display:flex;flex-direction:column;gap:2px;padding:12px 8px;flex:1}
.nav a,.fold{display:flex;align-items:center;gap:12px;height:36px;padding:0 12px;border-radius:6px;font-size:14px;color:#B9C6D2}
.nav a.on{background:#1F4160;color:#fff;font-weight:600}
.nav a:hover{color:#fff}
.fold{margin:0 8px 12px;border:0;background:none;font-family:inherit}
.mini{width:56px}.mini .brand{padding:0 14px}.mini .nav a,.mini .fold{padding:0;width:40px;justify-content:center}
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.top{height:52px;flex:none;background:#fff;border-bottom:1px solid #E3E9EE;display:flex;align-items:center;gap:16px;padding:0 32px;font-size:13px}
.crumbs{display:flex;gap:8px;align-items:center;flex:1;min-width:0;color:#5B6B7A}.crumbs b{color:#0A2E4D;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who{color:#5B6B7A}.out{display:inline-flex;gap:8px;align-items:center;border:0;background:none;font:inherit;color:#5B6B7A;padding:0;min-height:36px}
.head{background:#fff;border-bottom:1px solid #E3E9EE;padding:24px 32px 0;display:flex;flex-direction:column;gap:20px}
.headrow{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#5B6B7A}
.title{font:600 24px/1.3 'DM Sans',sans-serif;letter-spacing:-.01em;color:#0A2E4D}
.fr .title{font:700 26px/1.25 'Fraunces',serif;letter-spacing:0}
.sub{color:#5B6B7A;font-size:13.5px}
.acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tabs{display:flex;gap:24px;overflow-x:auto;scrollbar-width:none}
.tabs a{display:flex;align-items:center;gap:8px;height:40px;white-space:nowrap;color:#5B6B7A;border-bottom:2px solid transparent;font-size:14px}
.tabs a.on{color:#0A2E4D;font-weight:600;border-bottom-color:#0A2E4D}
.tabs.salmon a.on{border-bottom-color:#E67E50}
.n{font-size:12px;font-weight:500;background:#EDF1F4;color:#4A5A69;border-radius:4px;padding:1px 6px}
.n.hot{background:#E67E50;color:#0A2E4D;font-weight:600}
.notabs{padding-bottom:24px}
.body{padding:24px 32px 40px;display:flex;flex-direction:column;gap:20px;flex:1}
.b{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:34px;padding:0 14px;border-radius:6px;border:1px solid #D5DEE5;background:#fff;color:#0A2E4D;font:500 13px 'DM Sans',sans-serif;white-space:nowrap}
.b.navy{background:#0A2E4D;border-color:#0A2E4D;color:#fff}
.b.salmon{background:#E67E50;border-color:#E67E50;color:#0A2E4D;font-weight:600}
.b.sm{height:28px;padding:0 10px;font-size:12.5px}
.b.on{background:#E7EEF4;border-color:#B7C6D3}
.in{height:34px;border:1px solid #D5DEE5;border-radius:6px;background:#fff;color:#0A2E4D;font:400 13.5px 'DM Sans',sans-serif;padding:0 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.phone button.in{white-space:nowrap;font-size:15px}
.in.ph0{color:#5B6B7A}.in.area{height:auto;align-items:flex-start;padding:10px;white-space:pre-line;justify-content:flex-start}
.f{display:flex;flex-direction:column;gap:6px;min-width:0}.f>span{font-size:12.5px;font-weight:500;color:#4A5A69}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.card{background:#fff;border:1px solid #E3E9EE;border-radius:8px;min-width:0}
.sec{display:flex;flex-direction:column;gap:10px;min-width:0}
.sec>h2,.h2{font:600 15px/1.4 'DM Sans',sans-serif}
.sech{display:flex;justify-content:space-between;align-items:center;gap:12px}
.t{width:100%;border-collapse:separate;border-spacing:0;overflow:clip;background:#fff;border:1px solid #E3E9EE;border-radius:8px;font-size:13.5px}
.t th[scope=col]{height:34px;padding:0 16px;text-align:left;font-size:12px;font-weight:500;color:#5B6B7A;background:#F8FAFB;border-bottom:1px solid #E3E9EE;white-space:nowrap}
.t td,.t th[scope=row]{padding:10px 16px;border-bottom:1px solid #EDF1F4;text-align:left;vertical-align:top;font-weight:400}
.t th[scope=row]{font-weight:600}
.t tbody tr:last-child td,.t tbody tr:last-child th{border-bottom:0}
.t .r,.t th[scope=col].r{text-align:right}
.m{color:#5B6B7A}.s{font-size:12.5px}.w{font-weight:600}
.one{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#0A2E4D;margin-right:8px;vertical-align:middle}
.badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:4px;border:1px solid #D5DEE5;background:#F8FAFB;color:#33475A;font-size:12px;font-weight:500;white-space:nowrap}
.badge.wait{background:#E7EEF4;border-color:#C5D3DF;color:#0A2E4D}.badge.done{background:#0A2E4D;border-color:#0A2E4D;color:#fff}.badge.off{background:#fff;color:#5B6B7A;border-style:dashed}
.rows{list-style:none;background:#fff;border:1px solid #E3E9EE;border-radius:8px}
.rows>li{padding:12px 16px;border-bottom:1px solid #EDF1F4;display:flex;flex-direction:column;gap:4px;font-size:13.5px;min-width:0}
.rows>li:last-child{border-bottom:0}
.rows>li.line{flex-direction:row;justify-content:space-between;align-items:center;gap:12px}
.lr{display:flex;justify-content:space-between;gap:12px;align-items:center}
.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.tile{background:#fff;border:1px solid #E3E9EE;border-radius:8px;padding:16px;display:flex;flex-direction:column;gap:4px;min-width:0}
.tile b{font-size:22px;font-weight:600;line-height:1.3}
.err{color:#A4321F}
.box{border:1px solid #F0CFC8;background:#FDF6F4;border-radius:8px;padding:12px 16px;color:#A4321F;font-size:13.5px}
.empty{background:#fff;border:1px dashed #D5DEE5;border-radius:8px;padding:48px 24px;text-align:center;display:flex;flex-direction:column;gap:6px;align-items:center}
.prop{background:#F3F6F9;border:1px solid #D5DEE5;border-radius:6px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.phone{flex-direction:column}
.phone .top{padding:0 8px 0 4px;gap:4px;height:56px}
.phone .burger{width:44px;height:44px;border:0;background:none;color:#0A2E4D;display:flex;align-items:center;justify-content:center}
.phone .head{padding:16px 16px 0;gap:14px}.phone .notabs{padding-bottom:16px}
.phone .headrow{flex-direction:column;gap:12px}
.phone .tabs{gap:20px;margin:0 -16px;padding:0 16px}.phone .tabs a{height:44px}
.phone .body{padding:16px 16px 32px;gap:16px}
.phone .b{height:44px}.phone .b.sm{height:36px}.phone .in{min-height:44px;font-size:16px}
.phone .title{font-size:22px}
.phone .tiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
`

const NAV = [['inquiries', 'Inquiries', 'message-square', 'Inquiries'], ['care', 'Opieka', 'heart-handshake', 'Care'], ['guides', 'Guides', 'users', 'Guides'], ['pages', 'Pages', 'layout-template', 'Pages'], ['emails', 'Emails', 'mail', 'Emails'], ['numbers', 'Numbers', 'chart-column', 'Numbers'], ['bot', 'Bot settings', 'bot', 'BotSettings']]
const out = []

function file(name, title, w, inner, group) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&amp;family=Fraunces:wght@700&amp;display=swap">
<style>${CSS}</style>
</helmet>
${inner}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":900}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`
  writeFileSync(new URL(`${name}.dc.html`, HERE), html)
  out.push({ name, title, w, group })
}

const btn = (label, kind = '', ic) => `<button type="button" class="b ${kind}">${ic ? icon(ic, 14) : ''}${label}</button>`
const link = (label, href, kind = '', ic) => `<a href="${href}.dc.html" class="b ${kind}">${ic ? icon(ic, 14) : ''}${label}</a>`
const sel = (label, style = '') => `<button type="button" class="in" style="${style}">${label}${icon('chevron-down', 14)}</button>`
const inp = (value, ph, style = '') => `<div class="in ${ph ? 'ph0' : ''}" style="${style}"><span class="one">${value || '<br>'}</span></div>`
const fld = (label, control, style = '') => `<div class="f" style="${style}"><span>${label}</span>${control}</div>`
const badge = (t, k = '') => `<span class="badge ${k}">${t}</span>`
const table = (cols, rows) => `<table class="t"><thead><tr>${cols.map(([c, w, r]) => `<th scope="col" class="${r ? 'r' : ''}" style="width:${w}%">${c || '<br>'}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((c, i) => i === 0 ? `<th scope="row">${c}</th>` : `<td class="${cols[i][2] ? 'r' : ''}">${c || '<br>'}</td>`).join('')}</tr>`).join('')}</tbody></table>`
const list = (rows, line) => `<ul class="rows">${rows.map(r => `<li class="${line ? 'line' : ''}">${r}</li>`).join('')}</ul>`
const sec = (h, inner, right = '') => `<section class="sec">${right ? `<div class="sech"><h2 class="h2">${h}</h2>${right}</div>` : `<h2>${h}</h2>`}${inner}</section>`

function tabs(items, phone, cls = '') {
  return `<nav class="tabs ${cls}" aria-label="Tabs">${items.map(([label, href, n, on]) => `<a href="${href}${phone ? 'Phone' : ''}.dc.html" class="${on ? 'on' : ''}"${on ? ' aria-current="page"' : ''}>${label}${n == null ? '' : `<span class="n">${n}</span>`}</a>`).join('')}</nav>`
}
const side = (nav, mini) => `<aside class="side ${mini ? 'mini' : ''}"><div class="brand">${mini ? '<div style="width:28px;overflow:hidden"><img src="./logo-white.png" alt="FjordAnglers" style="height:26px;display:block"></div>' : '<img src="./logo-white.png" alt="FjordAnglers" style="height:26px;width:auto">'}</div><nav class="nav" aria-label="Sections">${NAV.map(([id, l, ic, f]) => `<a href="${f}.dc.html" class="${id === nav ? 'on' : ''}" ${mini ? `aria-label="${l}" title="${l}"` : ''}>${icon(ic)}${mini ? '' : l}</a>`).join('')}</nav><button type="button" class="fold" ${mini ? 'aria-label="Expand menu"' : ''}>${icon(mini ? 'panel-left-open' : 'panel-left-close')}${mini ? '' : 'Collapse'}</button></aside>`

/** One screen: writes the desktop and the phone file. `body(phone)` gives the content of the open tab. */
function screen({ name, title, nav, crumbs, group, label, h1, sub = '', acts = () => '', below = () => '', tab, body, mini, minH = 900, noHead }) {
  for (const phone of [false, true]) {
    const crumbHtml = crumbs.map(([t, f], i) => i === crumbs.length - 1 ? `<b>${t}</b>` : `<a href="${f}${phone ? 'Phone' : ''}.dc.html">${t}</a><span aria-hidden="true">/</span>`).join('')
    const head = noHead ? '' : `<section class="head ${tab ? '' : 'notabs'}"><div class="headrow"><div style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="eyebrow">${label}</span><h1 class="title">${h1}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${acts(phone) ? `<div class="acts">${acts(phone)}</div>` : ''}</div>${below(phone)}${tab ? tabs(tab, phone) : ''}</section>`
    const content = `${head}<div class="body">${body(phone)}</div>`
    file(name + (phone ? 'Phone' : ''), title + (phone ? ' — phone' : ''), phone ? 390 : 1440, phone
      ? `<div class="app phone" style="width:390px;min-height:844px"><header class="top"><button type="button" class="burger" aria-label="Open navigation">${icon('menu', 20)}</button><div class="crumbs">${crumbHtml}</div></header>${content}</div>`
      : `<div class="app" style="width:1440px;min-height:${minH}px">${side(nav, mini)}<div class="main"><header class="top"><div class="crumbs">${crumbHtml}</div><span class="who">Adam Seed</span><button type="button" class="out">${icon('log-out', 14)}Log out</button></header>${content}</div></div>`, group)
  }
}

// ── Inquiries: list ───────────────────────────────────────────────────────────
const PH = { New: '', 'Collecting info': '', 'Waiting guide': 'wait', 'Offer presented': 'wait', 'Awaiting payment': 'wait', Paid: 'done', Completed: 'off', Lost: 'off', Cancelled: 'off', Postponed: 'off' }
const inq = {
  maria: [1, 'Maria Example', 'IS · 1 angler · 1 day', 'file-text', 'Client: “Is there any availability for a salmon day near Reykjavik in July?”', '', 'New', '', '35 min ago'],
  john: [0, 'John Smith', 'Taupō · 2 anglers · 3 days', 'mail', 'You: “Hi John, Josh is free on 10–12 February. The price for two anglers and three full days is 3,960 NZD…”', 'Dwóch wędkarzy, 3 dni na Tongariro w lutym; oferta wysłana, czekamy na decyzję.', 'Offer presented', 'cisza klienta: 4 dni', '18 Dec'],
  eve: [0, 'Eve Seed', 'NO · 1 angler', 'message-square', 'You to guide: “Are you free in the first week of June?”', '', 'Waiting guide', 'cisza przewodnika: 5 dni', '17 Dec'],
  peter: [1, 'Peter Sample', 'Bergen · 4 anglers · 5 days', 'mail', 'Client: “We land in Bergen. Is the first week of May too early?”', 'Czterech znajomych, troć w Norwegii w maju; pyta, czy pierwszy tydzień to nie za wcześnie.', 'Collecting info', '', '3h ago'],
  frida: [0, 'Frida Weekly', 'IS · 1 angler', 'mail', 'You: “Which month are you thinking about?”', '', 'Collecting info', 'cisza klienta: 1 dzień', 'yesterday'],
  otto: [0, 'Otto Gap', 'IS · 1 angler · 2 days', 'mail', 'You: “Here is the link to pay the deposit.”', '', 'Awaiting payment', 'cisza klienta: 1 dzień', 'yesterday'],
  anna: [0, 'Anna Placeholder', 'CL · 2 anglers · 7+ days', 'file-text', 'Client: “Thinking about next year.”', '', 'Postponed', 'returns 1 Mar', '2 Dec'],
  liam: [0, 'Liam Testcase', 'NZ · 2 anglers · 3 days', 'mail', 'Client: “Deposit paid, see you in January.”', '', 'Paid', '', '19 Dec'],
  kari: [0, 'Kari Weekly', 'IS · 1 angler', 'mail', 'Client: “Thank you for a great week.”', '', 'Completed', '', '7 Dec'],
  dave: [0, 'Dave Seed', 'IS · 1 angler', 'mail', 'You: “All the best, and tight lines.”', '', 'Lost', '', '15 May'],
}
const ICOLS = [['Client', 15], ['Trip', 19], ['Last message', 41], ['Phase', 16], ['Activity', 9, 1]]
const inqRows = (keys, phone) => {
  const rows = keys.map(k => inq[k])
  const name = r => `<a href="InquiryConversation${phone ? 'Phone' : ''}.dc.html">${r[0] ? '<span class="dot" role="img" aria-label="Unread"></span>' : ''}${r[1]}</a>`
  const msg = r => `<span style="display:flex;gap:8px;align-items:center;min-width:0"><span class="m" style="display:flex">${icon(r[3], 13)}</span><span class="one ${r[0] ? 'w' : ''}">${r[4]}</span></span>`
  if (phone) return list(rows.map(r => `<div class="lr"><span class="w one">${name(r)}</span><span class="m s" style="white-space:nowrap">${r[8]}</span></div><div class="m s">${r[2]}</div>${msg(r)}${r[5] ? `<div class="m s">${r[5]}</div>` : ''}<div class="bar" style="margin-top:4px">${badge(r[6], PH[r[6]])}${r[7] ? `<span class="m s">${r[7]}</span>` : ''}</div>`))
  return table(ICOLS, rows.map(r => [name(r), `<span class="m">${r[2]}</span>`, `<div style="width:460px">${msg(r)}${r[5] ? `<span class="one m s" style="margin-top:2px">${r[5]}</span>` : ''}</div>`, `${badge(r[6], PH[r[6]])}${r[7] ? `<div class="m s" style="margin-top:4px">${r[7]}</div>` : ''}`, `<span class="m" style="white-space:nowrap">${r[8]}</span>`]))
}
const inqFilters = (phone, q) => phone
  ? `<div class="bar">${inp(q ?? 'Search by name or e-mail', !q, 'width:100%')}${sel('All phases', 'flex:1')}${sel('All countries', 'flex:1')}${btn('Unread')}</div>`
  : `<div class="bar">${inp(q ?? 'Search by name or e-mail', !q, 'width:320px')}${sel('All phases', 'width:170px')}${sel('All countries', 'width:170px')}${btn('Unread')}</div>`
const inqTabs = (on, n = [3, 6, 2, 1, 3]) => ['Dziś', 'Active', 'Waiting on us', 'Postponed', 'Closed'].map((l, i) => [l, ['Inquiries', 'InquiriesActive', 'InquiriesWaiting', 'InquiriesPostponed', 'InquiriesClosed'][i], n[i], i === on])
const inqList = (name, title, on, body, n) => screen({ name, title, nav: 'inquiries', group: 'inquiries', crumbs: [['Inquiries']], label: 'FjordAnglers Admin', h1: 'Inquiries', tab: inqTabs(on, n), body })
inqList('Inquiries', 'Inquiries — Dziś', 0, p => inqFilters(p) + inqRows(['maria', 'john', 'eve'], p))
inqList('InquiriesActive', 'Inquiries — Active', 1, p => inqFilters(p) + inqRows(['maria', 'peter', 'frida', 'otto', 'john', 'eve'], p))
inqList('InquiriesWaiting', 'Inquiries — Waiting on us', 2, p => inqFilters(p) + inqRows(['maria', 'peter'], p))
inqList('InquiriesPostponed', 'Inquiries — Postponed', 3, p => inqFilters(p) + inqRows(['anna'], p))
inqList('InquiriesClosed', 'Inquiries — Closed', 4, p => inqFilters(p) + inqRows(['liam', 'kari', 'dave'], p))

// ── Inquiries: card ───────────────────────────────────────────────────────────
const summary = phone => `<div class="card" style="background:#F8FAFB;padding:${phone ? '14px' : '16px'};display:flex;flex-direction:column;gap:12px"><div><span class="eyebrow">Summary</span><p style="margin-top:4px;font-weight:500">Dwóch wędkarzy, 3 dni na Tongariro w lutym; oferta wysłana, czekamy na decyzję.</p></div><div style="display:grid;grid-template-columns:${phone ? '1fr' : 'repeat(3,minmax(0,1fr))'};gap:${phone ? '8px' : '24px'};font-size:13.5px"><div><span class="m">Agreed</span><p>10–12 lutego 2027; baza w Taupō; przewodnik Josh ma wolne terminy</p></div><div><span class="m">Missing</span><p>kto kupuje licencję; rozmiary butów</p></div><div><span class="m">Next step</span><p>Zapytać, czy oferta pasuje i czy wysłać link do wpłaty.</p></div></div></div>`
const card = (name, title, on, body) => screen({
  name, title, nav: 'inquiries', group: 'inquiry-card', crumbs: [['Inquiries', 'Inquiries'], ['John Smith']], label: 'Inquiry', h1: 'John Smith',
  sub: 'john.smith@example.com · +1 555 010 0199<br>Taupō · 2 anglers · 3 days · cisza klienta: 4 dni',
  acts: p => `<span class="sub">Phase:</span>${sel('Offer presented', p ? 'flex:1;min-width:220px' : 'width:200px')}`, below: summary,
  tab: [['Conversation', 'InquiryConversation', 6, on === 0], ['Offer', 'InquiryOffer', null, on === 1], ['Guide request', 'InquiryGuideRequest', null, on === 2], ['History', 'InquiryHistory', null, on === 3]], body,
})
const THREAD = [['file-text', 'Inquiry form', '13 Dec, 12:35', 'Hi, two of us would like to fish the Tongariro for three days in February. We are intermediate fly fishers and have our own waders.'], ['mail', 'You', '14 Dec, 12:35', 'Hi John,\n\nThanks for writing. February is a good month on the Tongariro. Would you like to fish from a base in Taupō or move between rivers?\n\nTymon'], ['mail', 'Client', '15 Dec, 12:35', 'Taupō works for us. We would like three full days, 10 to 12 February if possible.'], ['message-square', 'You to guide', '16 Dec, 12:35', 'Josh, are you free 10–12 February for two anglers, three full days?'], ['message-square', 'Guide', '16 Dec, 14:35', 'Yes, all three days are free.'], ['mail', 'You', '18 Dec, 12:35', 'Hi John,\n\nJosh is free on 10–12 February. The price for two anglers and three full days is 3,960 NZD, with a deposit of 990 NZD to book.\n\nTymon']]
const thread = list(THREAD.map(([ic, who, at, text]) => `<div class="lr"><span class="w" style="display:flex;gap:8px;align-items:center"><span class="m" style="display:flex">${icon(ic, 14)}</span>${who}</span><span class="m s">${at}</span></div><p style="white-space:pre-line;line-height:1.55">${text}</p>`))
const reply = phone => `<div class="card" style="padding:16px;display:flex;flex-direction:column;gap:14px"><h2 class="h2">Reply</h2>${fld('Hint', `<div class="bar" style="flex-wrap:${phone ? 'wrap' : 'nowrap'}">${inp('give the price for 2 people, ask about dates', 1, phone ? 'width:100%' : 'flex:1')}${btn('Generate draft')}</div>`)}${fld('Draft', '<div class="in area" style="min-height:200px">Hi John,\n\nDid you have a chance to look at the plan for 10–12 February?</div>')}<div class="lr" style="flex-wrap:wrap"><div class="bar" style="gap:16px"><span class="sub">Send:</span><label class="bar"><input type="radio" name="ch" checked>e-mail</label><label class="bar"><input type="radio" name="ch">SMS (USA/Canada only)</label></div>${btn('Send', 'salmon')}</div></div>`
card('InquiryConversation', 'Inquiry — Conversation', 0, p => p ? thread + reply(p) : `<div style="display:grid;grid-template-columns:minmax(0,1fr) 440px;gap:24px;align-items:start">${thread}${reply(p)}</div>`)
const priceTiles = `<div class="tiles"><div class="tile"><span class="m s">Client price</span><b>3,960 NZD</b></div><div class="tile"><span class="m s">Deposit</span><b>990 NZD</b></div><div class="tile"><span class="m s">To the guide</span><b>2,970 NZD</b></div></div>`
card('InquiryOffer', 'Inquiry — Offer', 1, p => `<div class="sech" style="flex-wrap:wrap"><p><span class="m">Guide:</span> <span class="w">Josh Sample</span> · Full day · 3 days · 2 anglers · 10–12 Feb 2027</p><div class="acts">${btn('Draft offer')}${btn('Edit')}${btn('Create Link', 'salmon')}</div></div>${priceTiles}`)
card('InquiryOfferEdit', 'Inquiry — Offer, form open', 1, p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;max-width:760px"><h2 class="h2">Offer</h2><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px">${[['Guide', sel('Josh Sample')], ['Price-list item', sel('Full day')], ['Anglers', inp('2')], ['Days', inp('3')], ['First day', inp('10/02/2027')], ['Last day', inp('12/02/2027')]].map(([l, c]) => fld(l, c)).join('')}${fld('Client price (optional)', inp('', 1), 'grid-column:1 / -1')}</div><div class="acts">${btn('Save', 'salmon')}${btn('Cancel')}</div></div>`)
card('InquiryGuideRequest', 'Inquiry — Guide request', 2, p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;max-width:760px"><h2 class="h2">Ask guide</h2>${fld('Guide', sel('Josh Sample'))}${fld('Dates', `<div class="bar">${inp('10/02/2027', 0, 'width:140px')}<span class="m">–</span>${inp('12/02/2027', 0, 'width:140px')}${btn('Remove')}</div><div>${btn('Add date', 'sm', 'plus')}</div>`)}${fld('Send by', `<div class="bar" style="gap:16px;color:#0A2E4D;font-size:14px"><label class="bar"><input type="radio" name="g" checked>through the app</label><label class="bar"><input type="radio" name="g">WhatsApp link (from my phone)</label></div>`)}${fld('Note (WhatsApp message only)', '<div class="in area ph0" style="min-height:80px"><br></div>')}<div class="acts">${btn('Send', 'salmon')}${btn('Cancel')}</div></div>`)
const HIST = [['18 Dec, 12:35', 'Phase: Waiting guide → Offer presented', 'Adam Seed'], ['16 Dec, 14:35', 'Josh: available 10 Feb', 'Guide'], ['16 Dec, 12:35', 'Request sent to Josh · waiting', 'Adam Seed'], ['16 Dec, 12:35', 'Phase: Collecting info → Waiting guide', 'Adam Seed'], ['15 Dec, 12:35', 'Phase: New → Collecting info', 'System'], ['14 Dec, 12:35', 'Message sent · e-mail', 'Adam Seed'], ['13 Dec, 12:35', 'Inquiry created', 'Client']]
card('InquiryHistory', 'Inquiry — History', 3, p => p ? list(HIST.map(([t, w, who]) => `<span>${w}</span><span class="m s">${who} · ${t}</span>`)) : table([['What', 60], ['Who', 22], ['When', 18, 1]], HIST.map(([t, w, who]) => [`<span style="font-weight:400">${w}</span>`, `<span class="m">${who}</span>`, `<span class="m">${t}</span>`])))

// ── Opieka ────────────────────────────────────────────────────────────────────
const care = (name, title, on, body) => screen({ name, title, nav: 'care', group: 'care', crumbs: [['Opieka']], label: 'FjordAnglers Admin', h1: 'Opieka', tab: [['Na dziś', 'Care', 3, on === 0], ['Wyjazdy', 'CareTrips', 3, on === 1]], body })
const DUE = [['Potwierdź daty wyjazdu', 'Helga Weekly · Einar Sample · 8 VII (client, not confirmed)', 1], ['Potwierdź zaopiekowanie', 'Carol Seed · Hana Seed · 12 III – 15 III', 0], ['30 dni przed: logistyka, sprzęt', 'Liam Testcase · Josh Sample · 14 I – 16 I', 0]]
care('Care', 'Opieka — Na dziś', 0, p => list(DUE.map(([a, b, d]) => `<div class="lr" style="${p ? 'flex-direction:column;align-items:stretch' : ''}"><div><p class="w">${a}</p><p class="m">${b}</p></div><div class="bar">${d ? `${fld('Początek', inp('08/07/2027', 0, 'width:140px'))}${fld('Koniec', inp('08/07/2027', 0, 'width:140px'))}<span style="align-self:flex-end">${btn('Potwierdź')}</span>` : btn('Zrobione')}</div></div>`)))
const TRIPS = [['Liam Testcase', 'Josh Sample', '14 I – 16 I', '✓ AS · 20 XII', '—', '—', '—'], ['Carol Seed', 'Hana Seed', '12 III – 15 III', '—', '—', '—', '—'], ['Kari Weekly', 'Jon Seed · Completed', '1 XII – 3 XII', '✓ AS · 2 XI', '✓ AS · 3 XI', '✓ SS · 24 XI', '✓ AS · 6 XII']]
const TICK = ['zaopiekowane', '30 dni', '7 dni', 'po wyjeździe']
care('CareTrips', 'Opieka — Wyjazdy', 1, p => p ? list(TRIPS.map(r => `<div class="lr"><span class="w">${r[0]}</span><span>${r[2]}</span></div><span class="m s">${r[1]}</span><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;margin-top:4px" class="s">${TICK.map((t, i) => `<span><span class="m">${t}</span> ${r[i + 3]}</span>`).join('')}</div>`)) : table([['Trip', 24], ['Dates', 20], ...TICK.map(t => [t, 14])], TRIPS.map(r => [`${r[0]}<div class="m s" style="font-weight:400">${r[1]}</div>`, ...r.slice(2)])))

// ── Guides ────────────────────────────────────────────────────────────────────
const GUIDES = [['Josh Sample', 'NZ · Taupō <span class="m">(base unconfirmed)</span>', 'active', '3/43 ✓', '4 to confirm'], ['Einar Sample', 'IS <span class="m">(country unconfirmed)</span>', '—', '0/43 ✓', '1 to confirm'], ['Hana Seed', '—', '—', '0/43 ✓', '0 to confirm'], ['Jon Seed', '—', '—', '0/43 ✓', '0 to confirm'], ['Oskar Seed', '—', '—', '0/43 ✓', '0 to confirm']]
const conf = t => (t.startsWith('0') ? `<span class="m">${t}</span>` : `<span class="w">${t}</span>`)
screen({
  name: 'Guides', title: 'Guides — list', nav: 'guides', group: 'guides', crumbs: [['Guides']], label: 'FjordAnglers Admin', h1: 'Guides', acts: p => btn('Extract from conversations (all)') + link('New guide', `GuideNew${p ? 'Phone' : ''}`, 'salmon', 'plus'),
  body: p => `<div class="bar">${inp('Search by name', 1, p ? 'width:100%' : 'width:320px')}${sel('All countries', p ? 'flex:1' : 'width:170px')}${sel('All statuses', p ? 'flex:1' : 'width:170px')}</div>${p ? list(GUIDES.map(g => `<div class="lr"><a class="w" href="GuideDetailsPhone.dc.html">${g[0]}</a><span class="s">${conf(g[4])}</span></div><div class="lr s"><span>${g[1]}</span><span class="m">${g[2]} · ${g[3]}</span></div>`)) : table([['Name', 26], ['Place', 32], ['Status', 14], ['Confirmed', 14, 1], ['To confirm', 14, 1]], GUIDES.map(g => [`<a href="GuideDetails.dc.html">${g[0]}</a>`, g[1], g[2] === '—' ? g[2] : badge(g[2]), `<span class="m">${g[3]}</span>`, conf(g[4])]))}`,
})
const guide = (name, title, on, body) => screen({
  name, title, nav: 'guides', group: 'guide-card', crumbs: [['Guides', 'Guides'], ['Josh Sample']], label: 'Guide', h1: 'Josh Sample', sub: 'Conversations indexed: 4/4 · Last run 20 Dec, 10:12', acts: p => link('Public profile', `GuideProfile${p ? 'Phone' : ''}`) + btn('Extract from conversations'),
  tab: ['Details', 'Prices', 'Areas', 'App & files', 'Photos'].map((l, i) => [l.replace('&', '&amp;'), ['GuideDetails', 'GuidePrices', 'GuideAreas', 'GuideFiles', 'GuidePhotos'][i], [3, 1, null, null, null][i], i === on]), body,
})
const OK = v => ['ok', v], P = (v, q) => ['p', v, q]
const GROUPS = [
  ['Who', [['Name', OK('Josh Sample')], ['Company'], ['Country', OK('New Zealand')], ['Region'], ['Base', P('Taupō', 'I live in Taupō, ten minutes from the river')], ['Languages', P('English', 'English only, sorry')]]],
  ['Cooperation', [['Status', OK('active')], ['First choice for locations']]],
  ['Contact', [['Channels'], ['Preferred channel'], ['Response speed']]],
  ['Agreement', [['Agreement'], ['Date'], ['Channel'], ['Party name'], ['Party address'], ['Party number'], ['Proof', 'file']]],
  ['Settlement', [['Deposit the guide requires'], ['Payment methods'], ['Cancellation rules']]],
  ['Scope', [['Included'], ['Not included'], ['Max anglers', P('3', 'Three in the boat is the maximum')]]],
  ['Licence', [['Who buys it'], ['Guide helps'], ['Approximate price']]],
  ['Pickup', [['Place'], ['Range'], ['Time']]],
  ['Season', [['Opens'], ['Closes'], ['Best period']]],
  ['Description', [['Waters'], ['Species'], ['Techniques by season'], ['Wading or boat'], ['Difficulty'], ['Beginners'], ['Day plan'], ['Client gear'], ['Bad weather plan'], ['Accommodation'], ['Limitations']]],
]
const field = phone => ([l, v]) => {
  const val = v == null ? '<span class="m">—</span>' : v === 'file' ? '<span class="m">—<br><span class="s">Upload the file under Files first.</span></span>'
    : v[0] === 'ok' ? `<div>${v[1]}<div class="m s">✓ confirmed (Stefan Seed, 17 Dec 2026)</div></div>`
    : `<div class="prop"><div><span class="w">${v[1]}</span><div class="m s">conversation · <a href="#" style="text-decoration:underline">«${v[2]}»</a></div></div><div class="acts">${btn('Confirm', 'navy sm')}${btn('Correct', 'sm')}${btn('Reject', 'sm')}</div></div>`
  const act = v == null ? btn('Add', 'sm') : v === 'file' ? btn('choose from files', 'sm') : v[0] === 'ok' ? btn('Correct', 'sm') + btn('Withdraw', 'sm') : ''
  return phone ? `<div class="lr" style="align-items:flex-start"><span class="m s">${l}</span>${v == null || v === 'file' ? act : ''}</div>${v == null ? '' : val}${Array.isArray(v) && v[0] === 'ok' ? `<div class="acts">${act}</div>` : ''}`
    : `<div style="display:grid;grid-template-columns:200px minmax(0,1fr) auto;gap:16px;align-items:start"><span class="m">${l}</span>${val}<div class="acts">${act}</div></div>`
}
guide('GuideDetails', 'Guide — Details', 0, p => GROUPS.map(([g, fs]) => p ? sec(g, list(fs.map(field(p)))) : `<section style="display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px"><h2 class="h2" style="padding-top:12px">${g}</h2>${list(fs.map(field(p)))}</section>`).join(''))
const ENTRIES = [['Full day', 'NZD · per day · All areas · no date limits', [['2 anglers', 'NZ$990', 'NZ$1,188', 'NZ$891', 'NZ$297'], ['3 anglers', 'NZ$1,150', 'NZ$1,380', 'NZ$1,035', 'NZ$345']], 'typed by a person · ✓ confirmed (Stefan Seed, 17 Dec 2026)', [['Correct'], ['Add number of anglers'], ['Withdraw']]], ['Half day', 'NZD · per day · All areas · no date limits', [['2 anglers', 'NZ$650', 'NZ$780', 'NZ$585', 'NZ$195']], 'conversation · «Half days are 650 for two» · proposed', [['Confirm', 'navy'], ['Correct'], ['Add number of anglers'], ['Reject']]]]
guide('GuidePrices', 'Guide — Prices', 1, p => `<div class="sech"><h2 class="h2">Price list</h2>${btn('Add entry', 'salmon', 'plus')}</div>${ENTRIES.map(([n, meta, lines, src, acts]) => `<section class="card"><div style="padding:14px 16px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><p class="w">${n}</p><p class="m s">${meta}</p><p class="m s">${src}</p></div><div class="acts">${acts.map(([l, k = '']) => btn(l, `sm ${k}`)).join('')}</div></div><div style="padding:0 16px 16px">${p ? list(lines.map(l => `<div class="lr"><span>${l[0]}</span><span class="w">${l[1]}</span></div><span class="m s">client price ${l[2]} · to the guide ${l[3]} · FA deposit ${l[4]}</span>`)) : table([['Anglers', 28], ['Price', 18, 1], ['client price', 18, 1], ['to the guide', 18, 1], ['FA deposit', 18, 1]], lines)}</div></section>`).join('')}`)
const map = h => `<svg role="img" aria-label="Map with the area Tongariro" width="100%" height="${h}" viewBox="0 0 1150 420" preserveAspectRatio="xMidYMid slice" style="display:block;border-radius:8px;border:1px solid #E3E9EE"><rect width="1150" height="420" fill="#E9EEE8"></rect><path d="M520 0 C500 60 560 110 640 120 C740 130 800 70 790 0 Z" fill="#BFD6E4"></path><path d="M600 120 C590 190 540 230 560 300 S600 380 590 420" fill="none" stroke="#9FC0D3" stroke-width="5"></path><path d="M0 300 C300 260 420 340 600 280 S1000 180 1150 230" fill="none" stroke="#fff" stroke-width="7"></path><rect x="470" y="140" width="220" height="200" fill="#0A2E4D" fill-opacity=".14" stroke="#0A2E4D" stroke-width="2"></rect></svg>`
guide('GuideAreas', 'Guide — Areas', 2, p => `<div class="sech"><h2 class="h2">Areas</h2>${p ? '' : btn('Draw area', 'salmon')}</div>${map(p ? 260 : 420)}${p ? list([`<div><span class="w">Tongariro</span> <span class="m">· 0 prices</span></div><div class="acts">${btn('Rename', 'sm')}${btn('Delete', 'sm')}</div>`]) : table([['Area', 40], ['Prices', 20], ['', 40, 1]], [['Tongariro', '0 prices', `<span class="acts" style="justify-content:flex-end">${btn('Rename', 'sm')}${btn('Edit shape', 'sm')}${btn('Delete', 'sm')}</span>`]])}`)
guide('GuideFiles', 'Guide — App & files', 3, p => `${sec('App', list([`<span class="m s">Account</span><div class="bar"><span>No account.</span>${inp('guide@example.com', 1, p ? 'width:100%' : 'width:260px')}${btn('Create invite link', 'navy')}</div>`, '<div class="lr"><span class="m s">Push</span><span>off</span></div>', `<div class="lr"><div><span class="m s">Calendar</span><p>not connected</p></div>${btn('New calendar link')}</div>`]))}${sec('Files', (p ? list([`<div class="lr"><span class="w">agreement-josh.pdf</span><span class="m s">17 Dec</span></div><div class="acts">${btn('Preview', 'sm')}${btn('Delete', 'sm')}</div>`]) : table([['Name', 50], ['Size', 12, 1], ['Added', 18], ['', 20, 1]], [['agreement-josh.pdf', '212 KB', '<span class="m">17 Dec 2026</span>', `<span class="acts" style="justify-content:flex-end">${btn('Preview', 'sm')}${btn('Delete', 'sm')}</span>`]])) + '<p class="m s">PDF, JPG, PNG, HEIC, WebP, DOCX or XLSX, up to 25 MB</p>', btn('Upload', 'salmon', 'upload'))}`)
guide('GuidePhotos', 'Guide — Photos', 4, p => `<div class="sech"><div><h2 class="h2">Photos</h2><p class="m s">JPG, PNG or WebP, up to 25 MB</p></div>${btn('Add', 'salmon', 'plus')}</div><div style="display:grid;grid-template-columns:repeat(${p ? 2 : 4},minmax(0,1fr));gap:16px">${['#C9D8E2', '#D3DDD6', '#BFD0DC', '#DCE3E8'].map((c, i) => `<div class="card" style="overflow:hidden"><div style="height:${p ? 120 : 180}px;background:${c}"></div><div class="lr" style="padding:8px 12px"><span class="m s">Photo ${i + 1}</span>${btn('Delete', 'sm')}</div></div>`).join('')}</div>`)

// The two screens FA-A.33 brings (its task file, part C); only their look is decided here.
const areaIn = (t, h) => `<div class="in area" style="min-height:${h}px">${t || '<br>'}</div>`
const photoField = (l, c) => fld(l, `<div class="bar" style="flex-wrap:nowrap;gap:12px"><div style="width:${l === 'Photo' ? 64 : 112}px;height:64px;flex:none;border-radius:6px;background:${c}"></div><div class="acts">${btn('Choose from photos', 'sm')}${btn('Upload', 'sm')}</div></div>`)
const formSec = (phone, h, inner) => phone ? sec(h, `<div class="card" style="padding:16px;display:flex;flex-direction:column;gap:16px">${inner}</div>`) : `<section style="display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px"><h2 class="h2" style="padding-top:12px">${h}</h2><div class="card" style="padding:20px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;max-width:860px">${inner}</div></section>`
const WIDE = 'grid-column:1 / -1'
screen({
  name: 'GuideProfile', title: 'Guide — Public profile', nav: 'guides', group: 'guide-profile', crumbs: [['Guides', 'Guides'], ['Josh Sample', 'GuideDetails'], ['Public profile']], label: 'Josh Sample', h1: 'Public profile',
  acts: () => `${badge('Not on the site', 'off')}${btn('Show on the site')}${btn('Save', 'salmon')}`,
  body: p => formSec(p, 'Basics', `${fld('Name', inp('Josh Sample'))}${fld('Profile address', inp('/guides/josh-sample-new-zealand'))}${fld('Country', sel('New Zealand'))}${fld('Base (city)', inp('Taupō'))}`)
    + formSec(p, 'Photos', `${photoField('Photo', '#C9D8E2')}${photoField('Cover photo', '#D3DDD6')}${photoField('Background photo', '#BFD0DC')}`)
    + formSec(p, 'About', `${fld('About', areaIn('Josh guides the Tongariro and the rivers around Lake Taupō.', 120), WIDE)}${fld('Languages', inp('English'))}${fld('Species', inp('Rainbow trout, Brown trout'))}${fld('Years of experience', inp('12'))}`)
    + formSec(p, 'Links', `${fld('Instagram', inp('https://', 1))}${fld('YouTube', inp('https://', 1))}`),
})
screen({
  name: 'GuideNew', title: 'Guides — New guide', nav: 'guides', group: 'guide-profile', crumbs: [['Guides', 'Guides'], ['New guide']], label: 'Guides', h1: 'New guide', sub: 'A new guide is not on the site until you show them.',
  acts: () => btn('Save', 'salmon'),
  body: p => formSec(p, 'Basics', `${fld('Name *', inp(''))}${fld('Country *', sel('Choose a country'))}${fld('Profile address', inp('Filled in from the name and the country', 1))}${fld('Base (city)', inp(''))}`)
    + formSec(p, 'Photos', ['Photo', 'Cover photo', 'Background photo'].map(l => fld(l, `<div>${btn('Upload', 'sm')}</div>`)).join(''))
    + formSec(p, 'About', `${fld('About', areaIn('', 120), WIDE)}${fld('Languages', inp(''))}${fld('Species', inp(''))}${fld('Years of experience', inp(''))}`)
    + formSec(p, 'Links', `${fld('Instagram', inp('https://', 1))}${fld('YouTube', inp('https://', 1))}`),
})

// ── Pages, Emails ─────────────────────────────────────────────────────────────
const TREE = [['Iceland', [['Fly Fishing in Iceland', '/iceland', 'Visible'], ['A Day on Iceland’s Best Salmon Rivers', '/iceland/salmon-day', 'Hidden'], ['Example page', '/iceland/example', 'Visible'], ['Multi-day fishing trips in Iceland', '/iceland/multi-day', 'Hidden']]], ['Norway', [['Guided Fishing Trips in Norway', '/norway', 'Visible']]], ['New Zealand', [['New Zealand Fly Fishing Trips', '/new-zealand', 'Visible'], ['Multi-day trips', '/new-zealand/multi-day-trips', 'Visible'], ['Saltwater fly fishing', '/new-zealand/saltwater-fly-fishing', 'Visible']]]]
const vis = v => badge(v, v === 'Visible' ? 'wait' : 'off')
const pageTabs = on => [['Pages', 'Pages', null, on === 0], ['Shared sections and season calendars', 'PagesShared', null, on === 1]]
screen({
  name: 'Pages', title: 'Pages — list', nav: 'pages', group: 'pages', crumbs: [['Pages']], label: 'FjordAnglers Admin', h1: 'Pages', tab: pageTabs(0),
  body: p => TREE.map(([c, rows]) => sec(`${c} <span class="m" style="font-weight:400">(${rows.length})</span>`, (p ? list(rows.map(r => `<div class="lr"><a class="w" href="PageEditorPhone.dc.html">${r[0]}</a>${vis(r[2])}</div><span class="m s">${r[1]}</span>`)) : table([['Page', 48], ['Address', 36], ['State', 16]], rows.map(r => [`<a href="PageEditor.dc.html">${r[0]}</a>`, `<span class="m">${r[1]}</span>`, vis(r[2])]))), `<div class="acts">${btn('Country settings', 'sm')}${link('New page', `PageNew${p ? 'Phone' : ''}`, 'sm')}</div>`)).join(''),
})
const editorShot = (img, p) => `<div style="margin:${p ? '-16px -16px 0' : '-24px -32px 0'}"><img src="./${img}${p ? '-phone' : ''}.png" alt="The page editor from @fa/ui, exactly as it is today" style="display:block;width:100%"></div>`
screen({ name: 'PagesShared', title: 'Pages — shared (frame only)', nav: 'pages', group: 'pages', crumbs: [['Pages', 'Pages'], ['Shared']], label: 'FjordAnglers Admin', h1: 'Pages', tab: pageTabs(1), body: p => editorShot('shared-today', p) })
screen({ name: 'PageEditor', title: 'Pages — editor (frame only, menu collapsed)', nav: 'pages', group: 'pages', crumbs: [['Pages', 'Pages'], ['/patagonia']], noHead: true, mini: true, body: p => editorShot('editor-today', p) })
screen({ name: 'PageNew', title: 'Pages — New page', nav: 'pages', group: 'pages', crumbs: [['Pages', 'Pages'], ['New page']], label: 'Iceland', h1: 'New page', body: p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;max-width:760px"><div class="bar">${btn('From an experience', 'on')}${btn('Blank')}${btn('Duplicate')}</div>${fld('Experience', sel('Choose an experience'))}${fld('Address', `<div class="bar" style="flex-wrap:nowrap"><span class="m">/iceland/</span>${inp('', 1, 'flex:1')}</div>`)}<div>${btn('Create page', 'salmon')}</div><p class="m s">The page starts hidden.</p></div>` })
const MAILS = [['Inquiry received', 'Right after a client sends the form on the site.', '', 'Not changed yet'], ['Deposit link', 'With the link to pay the deposit.', 'Not sent at the moment', 'Not changed yet'], ['Deposit confirmed', 'After the client pays the deposit.', 'Not sent at the moment', 'Not changed yet']]
screen({ name: 'Emails', title: 'Emails — list', nav: 'emails', group: 'emails', crumbs: [['Emails']], label: 'FjordAnglers Admin', h1: 'Emails', sub: 'The texts of the e-mails clients get automatically. A saved change is in the next e-mail that goes out.', body: p => p ? list(MAILS.map(m => `<a class="w" href="EmailEditorPhone.dc.html">${m[0]}</a><span class="m">${m[1]}</span><div class="bar">${m[2] ? badge(m[2], 'off') : ''}<span class="m s">${m[3]}</span></div>`)) : table([['E-mail', 24], ['When', 40], ['State', 20], ['Changed', 16, 1]], MAILS.map(m => [`<a href="EmailEditor.dc.html">${m[0]}</a>`, `<span class="m">${m[1]}</span>`, m[2] ? badge(m[2], 'off') : '', `<span class="m">${m[3]}</span>`])) })
const texts = `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px"><p class="m s">Variables you can use here: {firstName} {tripTitle} {replyBy} {dates} {ref} {country}. A variable with no value for a client is left out.</p>${fld('Subject', inp('{country}, {dates}: your inquiry is with us'))}${fld('Preview line', inp('You’ll hear back from me with availability and a price'))}${fld('Label above the heading', inp('Inquiry received'))}${fld('Heading', inp('Thanks, {firstName}. Your {country} trip is in good hands'))}${fld('Text above the card', '<div class="in area" style="min-height:88px">I’ve passed your request to our guides in {country}. You’ll hear back from me with availability and a price by {replyBy}.</div>')}${fld('Steps', `<div class="prop">${fld('Step 1', inp('We check with the guide.'))}${fld('Step 2', inp('You get a plan and a price.'))}${fld('Step 3', inp('You decide.'))}</div>`)}${fld('Text at the end', '<div class="in area" style="min-height:72px">Anything you’d like the guide to know? Just reply to this email.</div>')}${fld('Signature', '<div class="in area">Tymon\nFjordAnglers</div>')}</div>`
const mailPreview = `<div class="sec"><div class="bar"><span class="m s">Example client</span>${btn('Iceland', 'sm on')}${btn('New Zealand', 'sm')}${btn('No country', 'sm')}</div><div class="card" style="overflow:hidden"><div style="padding:12px 16px;border-bottom:1px solid #EDF1F4"><span class="m s">Subject</span><p class="w">Iceland, 8 July: your inquiry is with us</p></div><div style="background:#F0F3F5;padding:24px 16px"><div style="background:#fff;border-radius:8px;padding:24px;display:flex;flex-direction:column;gap:12px;max-width:520px;margin:0 auto"><img src="./logo-dark.png" alt="FjordAnglers" style="height:24px;width:123px"><span class="eyebrow">Inquiry received</span><p style="font:700 22px/1.3 'Fraunces',serif">Thanks, Maria. Your Iceland trip is in good hands</p><p>I’ve passed your request to our guides in Iceland. You’ll hear back from me with availability and a price by Thursday.</p><p>1. We check with the guide.<br>2. You get a plan and a price.<br>3. You decide.</p><p>Tymon<br>FjordAnglers</p></div></div></div></div>`
screen({ name: 'EmailEditor', title: 'Emails — editor', nav: 'emails', group: 'emails', crumbs: [['Emails', 'Emails'], ['Inquiry received']], label: 'E-mail', h1: 'Inquiry received', sub: 'Right after a client sends the form on the site.', acts: () => `<span class="m s">Not saved yet</span>${btn('Send test to me')}${btn('Save', 'salmon')}`, body: p => p ? texts + mailPreview : `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;align-items:start">${texts}${mailPreview}</div>` })

// ── Numbers ───────────────────────────────────────────────────────────────────
const NUMTILES = '<div class="tiles"><div class="tile"><span class="m s">Offers</span><b>4,120 €</b><span class="m s">1 without a frozen rate, not in the sum</span></div><div class="tile"><span class="m s">Deposits</span><b>1,030 €</b><span class="m s">EUR, rate frozen at the event</span></div></div>'
const numbers = (name, title, on, body) => screen({ name, title, nav: 'numbers', group: 'numbers', crumbs: [['Numbers']], label: 'Only for the owner', h1: 'Numbers', sub: '25 XI – 22 XII vs 28 X – 24 XI', acts: p => sel('Last 4 weeks', 'width:170px'), tab: [['Funnel', 'Numbers', null, on === 0], ['Per location', 'NumbersLocation', null, on === 1], ['Per trip length', 'NumbersLength', null, on === 2]], body: p => NUMTILES + body(p) })
const FUN = [['New', 13, '+550%', '—'], ['Collecting info', 6, '+500%', '46%'], ['Waiting guide', 3, '+200%', '50%'], ['Offer presented', 3, '+200%', '100%'], ['Awaiting payment', 2, '+100%', '67%'], ['Paid', 2, '+100%', '100%']]
numbers('Numbers', 'Numbers — Funnel', 0, p => p ? list(FUN.map(r => `<div class="lr"><span class="w">${r[0]}</span><span class="w">${r[1]}</span></div><div class="lr m s"><span>vs prev. ${r[2]}</span><span>from previous stage ${r[3]}</span></div>`)) : table([['Funnel', 40], ['Count', 15, 1], ['vs prev.', 15, 1], ['Conversion from previous stage', 30, 1]], FUN))
const BD = ['New', 'Coll.', 'Wait.', 'Offer', 'Await.', 'Paid', 'Offers €', 'Deposits €']
const breakdown = (first, rows) => p => { const t = table([[first, 20], ...BD.map(b => [b, 10, 1])], rows); return p ? `<div style="overflow-x:auto;margin:0 -16px;padding:0 16px"><div style="width:720px">${t}</div></div>` : t }
numbers('NumbersLocation', 'Numbers — Per location', 1, breakdown('Per location', [['Iceland', 4, 2, 1, 1, 1, 1, '1,900 €', '475 €'], ['New Zealand', 2, 2, 2, 2, 1, 1, '2,220 €', '555 €'], ['Norway', 2, 1, 0, 0, 0, 0, '0 €', '0 €'], ['Chile', 1, 0, 0, 0, 0, 0, '0 €', '0 €'], ['Unknown', 4, 1, 0, 0, 0, 0, '0 €', '0 €']]))
numbers('NumbersLength', 'Numbers — Per trip length', 2, breakdown('Per trip length', [['Day trip', 1, 0, 0, 0, 0, 0, '0 €', '0 €'], ['Multi-day', 3, 2, 1, 1, 0, 0, '2,220 €', '0 €'], ['Unknown', 9, 4, 2, 2, 2, 2, '1,900 €', '1,030 €']]))

// ── Bot settings, Import ──────────────────────────────────────────────────────
screen({ name: 'BotSettings', title: 'Bot settings', nav: 'bot', group: 'bot', crumbs: [['Bot settings']], label: 'FjordAnglers Admin', h1: 'Bot settings', body: p => list([`<a class="lr" href="Import${p ? 'Phone' : ''}.dc.html"><span class="w">Import conversations</span><span class="m" aria-hidden="true">→</span></a>`]) })
const imp = (name, title, on, body) => screen({ name, title, nav: 'bot', group: 'bot', crumbs: [['Bot settings', 'BotSettings'], ['Import']], label: 'Bot settings', h1: 'Import', sub: 'Conversations indexed: 0/1', acts: () => btn('Index now'), tab: [['Upload', 'Import', null, on === 0], ['Without a person', 'ImportUnmatched', 1, on === 1], ['Imports', 'ImportHistory', null, on === 2]], body })
imp('Import', 'Import — Upload', 0, p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:12px;max-width:760px"><h2 class="h2">Upload a file</h2><div class="bar">${btn('Choose File', 'salmon', 'upload')}<span class="m">No file chosen</span></div><p class="m s">WhatsApp (.txt or .zip), Instagram and Messenger (.zip or JSON), mailbox (.mbox, or .zip of .eml), iMessage (file from the Mac script), guide profile (.md).</p></div>`)
imp('ImportUnmatched', 'Import — Without a person', 1, () => list([`<div class="lr"><span class="w">+64 555 0101</span><span class="m s">WhatsApp · 12 Nov 2026 – 14 Nov 2026 · 3 messages</span></div><div class="prop" style="gap:4px"><p><b>+64 555 0101:</b> Hey, still looking for guides around Rotorua?</p><p><b>FjordAnglers:</b> Yes, what do you charge for a full day?</p><p><b>+64 555 0101:</b> Around 900 for two.</p></div><div class="acts">${btn('Assign to…', 'navy')}${btn('Skip…')}</div>`]))
imp('ImportHistory', 'Import — Imports', 2, p => p ? list(['<span class="w">WhatsApp chat sample.zip</span><span class="m s">WhatsApp · 22 Dec 2026 · 3 messages · 3 new</span><span>No person</span><a href="#" style="text-decoration:underline">Show the conversation</a>']) : table([['File', 30], ['Channel', 14], ['Date', 14], ['Messages', 16, 1], ['Person', 12], ['', 14, 1]], [['WhatsApp chat sample.zip', 'WhatsApp', '22 Dec 2026', '3 · 3 new', 'No person', '<a href="#" style="text-decoration:underline;white-space:nowrap">Show the conversation</a>']]))

// ── Login, menu, states ───────────────────────────────────────────────────────
for (const phone of [false, true]) file('Login' + (phone ? 'Phone' : ''), 'Login' + (phone ? ' — phone' : ''), phone ? 390 : 1440, `<div class="app ${phone ? 'phone' : ''}" style="width:${phone ? 390 : 1440}px;min-height:${phone ? 844 : 900}px;align-items:center;justify-content:center;flex-direction:column;gap:24px;padding:16px"><img src="./logo-dark.png" alt="FjordAnglers" style="height:32px;width:164px"><div class="card" style="width:${phone ? '100%' : '380px'};padding:24px;display:flex;flex-direction:column;gap:16px"><h1 class="title">FjordAnglers Admin</h1><div class="f"><label for="e" class="s">Email address</label><input id="e" class="in" type="email"></div><div class="f"><label for="p" class="s">Password</label><input id="p" class="in" type="password"></div>${btn('Sign in', 'salmon')}</div></div>`, 'login')
for (const [name, title, items, who] of [['MenuOwnerPhone', 'Phone menu — owner', NAV, 'Adam Seed'], ['MenuStaffPhone', 'Phone menu — staff (no Numbers)', NAV.filter(n => n[0] !== 'numbers'), 'Stefan Seed']])
  file(name, title, 390, `<div class="app" style="width:390px;min-height:844px;background:#7C8B99"><aside class="side" style="width:272px"><div class="brand" style="height:56px;justify-content:space-between;padding-right:4px"><img src="./logo-white.png" alt="FjordAnglers" style="height:26px;width:133px"><button type="button" aria-label="Close navigation" style="width:44px;height:44px;border:0;background:none;color:#fff">${icon('x', 20)}</button></div><nav class="nav" aria-label="Sections">${items.map(([id, l, ic, f]) => `<a style="height:44px" href="${f}Phone.dc.html" class="${id === 'inquiries' ? 'on' : ''}">${icon(ic)}${l}</a>`).join('')}</nav><div style="border-top:1px solid #1F4160;padding:12px 20px"><p>${who}</p><button type="button" class="out" style="color:#B9C6D2;min-height:44px">${icon('log-out', 14)}Log out</button></div></aside></div>`, 'menu')
const EMPTY = (h, s, b = '') => `<div class="empty"><p class="w">${h}</p>${s ? `<p class="m">${s}</p>` : ''}${b}</div>`
inqList('StateEmpty', 'State — empty (search for a closed inquiry)', 0, p => inqFilters(p, 'dave') + EMPTY('No inquiries'), [0, 0, 0, 0, 1])
inqList('StateError', 'State — error', 0, () => '<div class="box" role="alert">Inquiries could not be loaded. Please reload the page.</div>', [null, null, null, null, null])
screen({ name: 'StateNoAccess', title: 'State — no access', nav: '', group: 'states', crumbs: [['Numbers']], noHead: true, body: () => EMPTY('No access', '') })

// ── Parts and choices ─────────────────────────────────────────────────────────
const box = (h, inner) => `<section class="sec"><h2>${h}</h2><div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px">${inner}</div></section>`
file('Parts', 'Shared parts', 1440, `<div class="app" style="width:1440px;flex-direction:column;padding:48px;gap:32px"><h1 class="title">Shared parts</h1><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px">
${box('Colours', `<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px">${[['#0A2E4D', 'Navy: text, menu'], ['#1F4160', 'Open menu item'], ['#5B6B7A', 'Quiet text'], ['#D5DEE5', 'Control border'], ['#E3E9EE', 'Lines'], ['#F8FAFB', 'Background'], ['#E67E50', 'Salmon'], ['#A4321F', 'Error text']].map(([c, l]) => `<div class="s"><div style="height:44px;border-radius:6px;border:1px solid #E3E9EE;background:${c}"></div><p class="w" style="margin-top:6px">${l}</p><p class="m">${c}</p></div>`).join('')}</div>`)}
${box('Buttons and fields', `<div class="acts">${btn('Send', 'salmon')}${btn('Confirm', 'navy')}${btn('Edit')}${btn('Add', 'sm')}${btn('Unread', 'on')}</div><div class="acts">${inp('Search by name', 1, 'width:220px')}${sel('All phases', 'width:170px')}</div><p class="err s">Not sent. Please try again.</p>`)}
${box('Phase badges', `<div class="acts">${Object.entries(PH).map(([l, k]) => badge(l, k)).join('')}</div><p class="m s">Light: our move or still talking · tinted: waiting for someone · navy: paid · dashed: closed or postponed</p>`)}
${box('Stat tile', '<div class="tiles"><div class="tile"><span class="m s">Client price</span><b>3,960 NZD</b></div><div class="tile"><span class="m s">Deposits</span><b>1,030 €</b><span class="m s">EUR, rate frozen at the event</span></div></div>')}
${box('Tabs', tabs([['Dziś', 'Inquiries', 3, 1], ['Active', 'InquiriesActive', 6], ['Waiting on us', 'InquiriesWaiting', 2], ['Postponed', 'InquiriesPostponed', 1], ['Closed', 'InquiriesClosed', 3]]))}
${box('Empty and error', `${EMPTY('No inquiries', '')}<div class="box">Inquiries could not be loaded. Please reload the page.</div>`)}
</div></div>`, 'parts')
const mock = (h1, cls, tabCls, action, n) => `<div class="card ${cls}" style="overflow:hidden"><div class="head" style="padding:20px 20px 0;gap:14px;border-bottom:0"><div class="headrow"><div><span class="eyebrow">Inquiry</span><p class="title">${h1}</p></div>${action}</div><nav class="tabs ${tabCls}"><a class="on">Offer</a><a>Conversation${n}</a><a>History</a></nav></div></div>`
const opt = (l, t, inner, picked) => `<div class="sec"><p class="bar"><b>${l}.</b> ${t} ${picked ? badge('wybrane', 'done') : ''}</p>${inner}</div>`
const mini = (tabsHtml, inner) => `<div class="card" style="overflow:hidden"><div style="padding:0 16px;border-bottom:1px solid #E3E9EE">${tabsHtml}</div><div style="padding:16px;display:flex;flex-direction:column;gap:12px">${inner}</div></div>`
const T = items => `<nav class="tabs" style="gap:18px">${items.map(([l, n, on]) => `<a class="${on ? 'on' : ''}">${l}<span class="n">${n}</span></a>`).join('')}</nav>`
const row = (a, b) => `<div class="lr"><span class="w">${a}</span><span class="m s">${b}</span></div>`
const grid = (n, inner) => `<div style="display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:24px;align-items:start">${inner}</div>`
file('Choices', 'Rozstrzygnięte 22 XII', 1440, `<div class="app" style="width:1440px;flex-direction:column;padding:48px;gap:44px"><h1 class="title">Rozstrzygnięte przez tj, 22 XII</h1>
<section class="sec" style="gap:16px"><h2>1. Gdzie jest „Do odezwania się dziś”?</h2>${grid(2, opt('A', 'Pierwsza grupa w zakładce Active', mini(T([['Active', 6, 1], ['Waiting on us', 2], ['Postponed', 1], ['Closed', 3]]), `<p class="w">Do odezwania się dziś (3)</p>${row('Maria Example', 'New')}${row('John Smith', 'cisza klienta: 4 dni')}${row('Eve Seed', 'cisza przewodnika: 5 dni')}<p class="w">Pozostałe (3)</p>${row('Peter Sample', '3h ago')}`)) + opt('B', 'Własna zakładka, otwierana jako pierwsza', mini(T([['Dziś', 3, 1], ['Active', 6], ['Waiting on us', 2], ['Postponed', 1], ['Closed', 3]]), `${row('Maria Example', 'New')}${row('John Smith', 'cisza klienta: 4 dni')}${row('Eve Seed', 'cisza przewodnika: 5 dni')}`), 1))}</section>
<section class="sec" style="gap:16px"><h2>2. Szukasz „dave”, a to zapytanie jest zamknięte</h2>${grid(2, opt('A', 'Zostajesz w zakładce; liczby przy zakładkach pokazują, gdzie są trafienia', mini(T([['Active', 0, 1], ['Waiting on us', 0], ['Postponed', 0], ['Closed', 1]]), `<div class="in">dave</div>${EMPTY('No inquiries', '')}`), 1) + opt('B', 'Wyniki ze wszystkich zakładek na jednej liście', mini(T([['Active', 0], ['Waiting on us', 0], ['Postponed', 0], ['Closed', 1]]), `<div class="in">dave</div>${row('Dave Seed', 'Lost · 15 May')}`)))}</section>
<section class="sec" style="gap:16px"><h2>3. Gdzie jest łosoś?</h2>${grid(3, opt('A', 'Główny przycisk ekranu', mock('John Smith', '', '', btn('Create Link', 'salmon'), '<span class="n">6</span>'), 1) + opt('B', 'Kreska pod otwartą zakładką', mock('John Smith', '', 'salmon', btn('Create Link', 'navy'), '<span class="n">6</span>')) + opt('C', 'Licznik tego, co czeka na nas', mock('John Smith', '', '', btn('Create Link', 'navy'), '<span class="n hot">1</span>')))}</section>
<section class="sec" style="gap:16px"><h2>4. Krój tytułów</h2>${grid(2, opt('A', 'Fraunces', mock('John Smith', 'fr', '', btn('Create Link', 'navy'), '')) + opt('B', 'DM Sans', mock('John Smith', '', '', btn('Create Link', 'navy'), ''), 1))}</section></div>`, 'choices')

console.log(JSON.stringify(out))
