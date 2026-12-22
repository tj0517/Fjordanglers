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
.phase{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:4px;font-size:12px;font-weight:500;white-space:nowrap;color:#0A2E4D}
.phase i,.key i{width:8px;height:8px;border-radius:50%;flex:none}.key i{border-radius:2px;width:10px;height:10px}
.delta{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 6px;border-radius:4px;font-size:12px;font-weight:600;white-space:nowrap}
.up{background:#E3F4E6;color:#006C10}.down{background:#FDEBDD;color:#8F3F00}.bad{background:#FBE3E1;color:#A4321F}.flat{background:#EDF1F4;color:#4A5A69}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}.phone .charts{grid-template-columns:minmax(0,1fr);gap:16px}
.chart{background:#fff;border:1px solid #E3E9EE;border-radius:8px;padding:16px 20px;display:flex;flex-direction:column;gap:12px;min-width:0}.phone .chart{padding:14px 15px}
.key{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;color:#4A5A69}.key span{display:inline-flex;align-items:center;gap:6px}
.kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}.phone .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.kpis b{font-variant-numeric:normal}
.hb{display:grid;grid-template-columns:128px minmax(0,1fr) auto;gap:8px 12px;align-items:center;font-size:13px}
.track{height:18px;position:relative;display:flex;gap:2px}.track u{display:block;height:18px;text-decoration:none}.track u:last-of-type{border-radius:0 4px 4px 0}
.track em{position:absolute;top:-3px;width:2px;height:24px;background:#5B6B7A}
.av{width:36px;height:36px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;color:#0A2E4D}
.pick{display:flex;align-items:center;gap:12px;width:100%;border:0;background:none;font:inherit;color:inherit;text-align:left;padding:8px 12px;border-radius:6px;min-height:52px}.pick.on{background:#E7EEF4}
.two{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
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
const PHASES = { New: ['#257DE0', '#E4EFFC'], 'Collecting info': ['#00B894', '#DDF5EF'], 'Waiting guide': ['#F2A600', '#FDF1D5'], 'Offer presented': ['#6A4CE2', '#ECE8FB'], 'Awaiting payment': ['#EE7FAC', '#FCE9F1'], Paid: ['#008A17', '#DEF1E1'], Completed: ['#4A5A69', '#EDF1F4'], Postponed: ['#8A99A7', '#F3F6F9'], Lost: ['#EC4647', '#FCE6E6'], Cancelled: ['#8A99A7', '#F3F6F9'] }
const phase = l => `<span class="phase" style="background:${PHASES[l][1]}"><i style="background:${PHASES[l][0]}"></i>${l}</span>`
const inq = {
  maria: [1, 'Maria Example', 'IS · 1 angler · 1 day', 'file-text', 'Client: “Is there any availability for a salmon day near Reykjavik in July?”', 'Jeden dzień na łososia koło Reykjaviku, lipiec.', 'New', '', '35 min ago', 'Odpisać: sprawdzić wolne dni na łososia koło Reykjaviku w lipcu.'],
  john: [0, 'John Smith', 'Taupō · 2 anglers · 3 days', 'mail', 'You: “Hi John, Josh is free on 10–12 February. The price for two anglers and three full days is 3,960 NZD…”', 'Dwóch wędkarzy, 3 dni na Tongariro w lutym; oferta wysłana, czekamy na decyzję.', 'Offer presented', 'cisza klienta: 4 dni', '18 Dec', 'Zapytać, czy oferta pasuje i czy wysłać link do wpłaty.'],
  eve: [0, 'Eve Seed', 'NO · 1 angler', 'message-square', 'You to guide: “Are you free in the first week of June?”', 'Jedna osoba, Norwegia, pierwszy tydzień czerwca.', 'Waiting guide', 'cisza przewodnika: 5 dni', '17 Dec', 'Przypomnieć przewodnikowi o pytaniu o pierwszy tydzień czerwca.'],
  peter: [1, 'Peter Sample', 'Bergen · 4 anglers · 5 days', 'mail', 'Client: “We land in Bergen. Is the first week of May too early?”', 'Czterech znajomych, troć w Norwegii w maju; pyta, czy pierwszy tydzień to nie za wcześnie.', 'Collecting info', '', '3h ago', 'Odpowiedzieć, czy pierwszy tydzień maja to nie za wcześnie na troć.'],
  frida: [0, 'Frida Weekly', 'IS · 1 angler', 'mail', 'You: “Which month are you thinking about?”', 'Islandia, jedna osoba, bez terminu.', 'Collecting info', 'cisza klienta: 1 dzień', 'yesterday', 'Poczekać na miesiąc wyjazdu; przypomnieć się w piątek.'],
  otto: [0, 'Otto Gap', 'IS · 1 angler · 2 days', 'mail', 'You: “Here is the link to pay the deposit.”', 'Dwa dni na Islandii, oferta przyjęta.', 'Awaiting payment', 'cisza klienta: 1 dzień', 'yesterday', 'Sprawdzić, czy wpłata doszła; link wysłany wczoraj.'],
  anna: [0, 'Anna Placeholder', 'CL · 2 anglers · 7+ days', 'file-text', 'Client: “Thinking about next year.”', 'Tydzień w Chile dla dwóch osób, w przyszłym roku.', 'Postponed', 'returns 1 Mar', '2 Dec', 'Wrócić do rozmowy 1 marca, gdy będzie znać termin.'],
  liam: [0, 'Liam Testcase', 'NZ · 2 anglers · 3 days', 'mail', 'Client: “Deposit paid, see you in January.”', 'Trzy dni w Nowej Zelandii, zadatek wpłacony.', 'Paid', '', '19 Dec', 'Wysłać listę sprzętu przed wyjazdem 14 stycznia.'],
  kari: [0, 'Kari Weekly', 'IS · 1 angler', 'mail', 'Client: “Thank you for a great week.”', 'Tydzień na Islandii, wyjazd się odbył.', 'Completed', '', '7 Dec', 'Poprosić o opinię i zgodę na zdjęcia.'],
  dave: [0, 'Dave Seed', 'IS · 1 angler', 'mail', 'You: “All the best, and tight lines.”', '', 'Lost', '', '15 May', ''],
}
const ICOLS = [['Client', 15], ['Trip', 19], ['Next step', 41], ['Phase', 16], ['Activity', 9, 1]]
const inqRows = (keys, phone) => {
  const rows = keys.map(k => inq[k])
  const name = r => `<a href="InquiryConversation${phone ? 'Phone' : ''}.dc.html">${r[0] ? '<span class="dot" role="img" aria-label="Unread"></span>' : ''}${r[1]}</a>`
  // The AI's next step, with its one-line summary under it; the last message only where the AI has written nothing yet.
  const msg = r => r[9] ? `<div><p class="two" style="font-weight:500">${r[9]}</p><p class="m s two" style="margin-top:2px">${r[5]}</p></div>` : `<span class="m" style="display:flex;gap:8px;align-items:center;min-width:0"><span style="display:flex">${icon(r[3], 13)}</span><span class="one">${r[4]}</span></span>`
  if (phone) return list(rows.map(r => `<div class="lr"><span class="w one">${name(r)}</span><span class="m s" style="white-space:nowrap">${r[8]}</span></div><div class="m s">${r[2]}</div>${msg(r)}<div class="bar" style="margin-top:4px">${phase(r[6])}${r[7] ? `<span class="m s">${r[7]}</span>` : ''}</div>`))
  return table(ICOLS, rows.map(r => [name(r), `<span class="m">${r[2]}</span>`, `<div style="max-width:440px">${msg(r)}</div>`, `${phase(r[6])}${r[7] ? `<div class="m s" style="margin-top:4px">${r[7]}</div>` : ''}`, `<span class="m" style="white-space:nowrap">${r[8]}</span>`]))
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
  acts: p => `<span class="sub">Phase:</span>${sel(phase('Offer presented'), p ? 'flex:1;min-width:220px;padding-left:6px' : 'width:210px;padding-left:6px')}`, below: summary,
  tab: [['Conversation', 'InquiryConversation', 6, on === 0], ['Offer', 'InquiryOffer', null, on === 1], ['Guide request', 'InquiryGuideRequest', null, on === 2], ['History', 'InquiryHistory', null, on === 3]], body,
})
const THREAD = [['file-text', 'Inquiry form', '13 Dec, 12:35', 'Hi, two of us would like to fish the Tongariro for three days in February. We are intermediate fly fishers and have our own waders.'], ['mail', 'You', '14 Dec, 12:35', 'Hi John,\n\nThanks for writing. February is a good month on the Tongariro. Would you like to fish from a base in Taupō or move between rivers?\n\nTymon'], ['mail', 'Client', '15 Dec, 12:35', 'Taupō works for us. We would like three full days, 10 to 12 February if possible.'], ['message-square', 'You to guide', '16 Dec, 12:35', 'Josh, are you free 10–12 February for two anglers, three full days?'], ['message-square', 'Guide', '16 Dec, 14:35', 'Yes, all three days are free.'], ['mail', 'You', '18 Dec, 12:35', 'Hi John,\n\nJosh is free on 10–12 February. The price for two anglers and three full days is 3,960 NZD, with a deposit of 990 NZD to book.\n\nTymon']]
const thread = list(THREAD.map(([ic, who, at, text]) => `<div class="lr"><span class="w" style="display:flex;gap:8px;align-items:center"><span class="m" style="display:flex">${icon(ic, 14)}</span>${who}</span><span class="m s">${at}</span></div><p style="white-space:pre-line;line-height:1.55">${text}</p>`))
const reply = phone => `<div class="card" style="padding:16px;display:flex;flex-direction:column;gap:14px"><h2 class="h2">Reply</h2>${fld('Hint', `<div class="bar" style="flex-wrap:${phone ? 'wrap' : 'nowrap'}">${inp('give the price for 2 people, ask about dates', 1, phone ? 'width:100%' : 'flex:1')}${btn('Generate draft')}</div>`)}${fld('Draft', '<div class="in area" style="min-height:200px">Hi John,\n\nDid you have a chance to look at the plan for 10–12 February?</div>')}<div class="lr" style="flex-wrap:wrap"><div class="bar" style="gap:16px"><span class="sub">Send:</span><label class="bar"><input type="radio" name="ch" checked>e-mail</label><label class="bar"><input type="radio" name="ch">SMS (USA/Canada only)</label></div>${btn('Send', 'salmon')}</div></div>`
card('InquiryConversation', 'Inquiry — Conversation', 0, p => p ? thread + reply(p) : `<div style="display:grid;grid-template-columns:minmax(0,1fr) 440px;gap:24px;align-items:start">${thread}${reply(p)}</div>`)
const priceTiles = `<div class="tiles"><div class="tile"><span class="m s">Client price</span><b>3,960 NZD</b></div><div class="tile"><span class="m s">Deposit</span><b>990 NZD</b></div><div class="tile"><span class="m s">To the guide</span><b>2,970 NZD</b></div></div>`
card('InquiryOffer', 'Inquiry — Offer', 1, p => `<div class="sech" style="flex-wrap:wrap"><p><span class="m">Guide:</span> <span class="w">Josh Sample</span> · Full day · 3 days · 2 anglers · 10–12 Feb 2027</p><div class="acts">${btn('Draft offer')}${btn('Edit')}${btn('Create Link', 'salmon')}</div></div>${priceTiles}`)
card('InquiryOfferEdit', 'Inquiry — Offer, form open', 1, p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;max-width:760px"><h2 class="h2">Offer</h2><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px">${[['Guide', sel('Josh Sample')], ['Price-list item', sel('Full day')], ['Anglers', inp('2')], ['Days', inp('3')], ['First day', inp('10/02/2027')], ['Last day', inp('12/02/2027')]].map(([l, c]) => fld(l, c)).join('')}${fld('Client price (optional)', inp('', 1), 'grid-column:1 / -1')}</div><div class="acts">${btn('Save', 'salmon')}${btn('Cancel')}</div></div>`)
const FACES = [['Josh Sample', 'JS', '#C9D8E2'], ['Daniel Sample', 'DS', '#D3DDD6'], ['Einar Sample', 'ES', '#E4DCCB'], ['Hana Seed', 'HS', '#DAD3E6'], ['Jon Seed', 'JS', '#D5DEE5']]
const face = ([, i, c], size = 36) => `<span class="av" style="background:${c};width:${size}px;height:${size}px;font-size:${size < 30 ? 11 : 13}px" aria-hidden="true">${i}</span>`
const pickRow = (g, on) => `<button type="button" class="pick ${on ? 'on' : ''}">${face(g)}<span class="w">${g[0]}</span></button>`
const askGuide = open => p => `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;max-width:760px"><h2 class="h2">Ask guide</h2>${fld('Guide', `<button type="button" class="in" style="height:52px;padding:0 12px" aria-haspopup="listbox"><span style="display:flex;align-items:center;gap:12px">${face(FACES[0])}<span class="w">Josh Sample</span></span>${icon('chevron-down', 14)}</button>${open ? `<div class="card" style="padding:8px;box-shadow:0 8px 24px rgba(10,46,77,.12)"><p class="m s" style="padding:6px 12px">First choice for this location</p>${pickRow(FACES[0], 1)}${pickRow(FACES[1])}<p class="m s" style="padding:10px 12px 6px;border-top:1px solid #EDF1F4;margin-top:6px">Other guides</p>${FACES.slice(2).map(g => pickRow(g)).join('')}</div>` : ''}`)}${fld('Dates', `<div class="bar">${inp('10/02/2027', 0, 'width:140px')}<span class="m">–</span>${inp('12/02/2027', 0, 'width:140px')}${btn('Remove')}</div><div>${btn('Add date', 'sm', 'plus')}</div>`)}${fld('Send by', `<div class="bar" style="gap:16px;color:#0A2E4D;font-size:14px"><label class="bar"><input type="radio" name="g" checked>through the app</label><label class="bar"><input type="radio" name="g">WhatsApp link (from my phone)</label></div>`)}${fld('Note (WhatsApp message only)', '<div class="in area ph0" style="min-height:80px"><br></div>')}<div class="acts">${btn('Send', 'salmon')}${btn('Cancel')}</div></div>`
card('InquiryGuideRequest', 'Inquiry — Guide request', 2, askGuide(false))
card('InquiryGuidePicker', 'Inquiry — Guide request, guide list open', 2, askGuide(true))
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
// An invented set of inquiries, counted by the rules of packages/core/src/numbers/funnel.ts, so every chart, tile and table agrees.
const STAGES = ['New', 'Collecting info', 'Waiting guide', 'Offer presented', 'Awaiting payment', 'Paid']
const VIOLET = PHASES['Offer presented'][0], GREEN = PHASES.Paid[0], GREY = '#C3CFD9'
let seed = 32
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const oneOf = pairs => { let r = rnd() * pairs.reduce((a, p) => a + p[1], 0); return pairs.find(p => (r -= p[1]) < 0)?.[0] ?? pairs[0][0] }
const cohort = (weeks, pass, places) => weeks.flatMap((n, week) => Array.from({ length: n }, () => {
  let stage = 0; while (stage < 5 && rnd() < pass[stage]) stage++
  const length = oneOf([['Day trip', 4], ['Multi-day', 5], ['Unknown', 2]]), offer = Math.round((length === 'Day trip' ? 500 + rnd() * 500 : 1500 + rnd() * 1900) / 10) * 10
  return { week, place: oneOf(places), length, stage, offer: stage >= 3 ? offer : 0, deposit: stage === 5 ? Math.round(offer * 0.25) : 0 }
}))
const NOW = cohort([5, 6, 4, 7, 6, 8, 7, 9, 8, 10, 9, 11, 8], [0.82, 0.74, 0.8, 0.5, 0.8], [['Iceland', 9], ['New Zealand', 7], ['Norway', 4], ['Patagonia', 3], ['Sweden', 1], ['Unknown', 2]])
const BEFORE = cohort([6, 5, 7, 5, 6, 6, 5, 7, 6, 5, 7, 6, 5], [0.8, 0.72, 0.68, 0.66, 0.8], [['Iceland', 9], ['New Zealand', 4], ['Norway', 6], ['Patagonia', 2], ['Sweden', 2], ['Unknown', 3]])
const WEEKS = ['23 IX', '30 IX', '7 X', '14 X', '21 X', '28 X', '4 XI', '11 XI', '18 XI', '25 XI', '2 XII', '9 XII', '16 XII']
const reached = (set, i) => set.filter(q => q.stage >= i).length
const sum = (set, k) => set.reduce((a, q) => a + q[k], 0)
const weekly = (set, f) => WEEKS.map((_, w) => f(set.filter(q => q.week === w)))
const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')
const pc = (a, b) => (b === 0 ? null : Math.round((a / b) * 100))
/** Better: green. A drop up to 20%: orange. A bigger one: red. The arrow says it without the colour. */
const tone = v => (v == null || v === 0 ? 'flat' : v > 0 ? 'up' : v >= -20 ? 'down' : 'bad')
const TONE = { up: '#0AAC23', down: '#F18A59', bad: '#DC3C3D', flat: '#8A99A7' }
const delta = (v, unit = '%') => `<span class="delta ${tone(v)}">${v == null ? '—' : v === 0 ? `0${unit}` : `${v > 0 ? '▲ +' : '▼ −'}${Math.abs(v)}${unit}`}</span>`
const change = (a, b) => pc(a - b, b)
const chart = (title, sub, inner, key) => `<section class="chart"><div><h2 class="h2">${title}</h2><p class="m s">${sub}</p></div>${key ? `<div class="key">${key.map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>` : ''}${inner}</section>`
const nice = max => { const step = [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000].find(x => max / x <= 4) ?? 5000; return [step, Math.ceil(max / step) * step] }
function plot(p, max, fmt, draw, H = 190) {
  const W = p ? 326 : 522, L = fmt(9999).length > 5 ? 56 : 26, [step, top] = nice(max), x = i => L + (i + 0.5) * ((W - L) / 13), y = v => 10 + (H - 34) * (1 - v / top)
  const grid = Array.from({ length: top / step + 1 }, (_, i) => `<line x1="${L}" x2="${W}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="${i ? '#E9EEF2' : '#B9C6D2'}"></line><text x="${L - 6}" y="${y(i * step) + 4}" text-anchor="end">${fmt(i * step)}</text>`).join('')
  const ticks = WEEKS.map((w, i) => (i % (p ? 4 : 2) === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${w}</text>` : '')).join('')
  return `<svg role="img" aria-label="Chart; the same numbers are in the table" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;max-width:100%;font:400 11.5px 'DM Sans',sans-serif" fill="#5B6B7A">${grid}${ticks}${draw(x, y, p ? 12 : 20)}</svg>`
}
const cap = (x, y0, y1, w, c, tip) => { const r = Math.min(4, y0 - y1); return `<path d="M${x} ${y0}V${y1 + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y0}Z" fill="${c}"><title>${tip}</title></path>` }
const columns = (p, stacks, fmt = num) => plot(p, Math.max(...stacks.map(s => s.reduce((a, v) => a + v[0], 0))), fmt, (x, y, w) => stacks.map((parts, i) => {
  const on = parts.filter(v => v[0] > 0); let base = 0
  return on.map(([v, c, l], k) => { const a = y(base) - (k ? 2 : 0); base += v; const tip = `${WEEKS[i]} · ${l}: ${fmt(v)}`; return k === on.length - 1 ? cap(x(i) - w / 2, a, y(base), w, c, tip) : `<rect x="${x(i) - w / 2}" y="${y(base)}" width="${w}" height="${a - y(base)}" fill="${c}"><title>${tip}</title></rect>` }).join('')
}).join(''))
const lines = (p, series) => plot(p, Math.max(...series.flatMap(s => s[0])), num, (x, y) => series.map(([vs, c, l]) => `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${vs.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"></polyline>${vs.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i === 12 ? 4 : 8}" fill="${c}" fill-opacity="${i === 12 ? 1 : 0}" ${i === 12 ? 'stroke="#fff" stroke-width="2"' : ''}><title>${WEEKS[i]} · ${l}: ${v}</title></circle>`).join('')}`).join(''))
const spark = (vs, c) => { const m = Math.max(...vs, 1); return `<svg aria-hidden="true" width="100%" height="28" viewBox="0 0 120 28" preserveAspectRatio="none" style="display:block;margin-top:4px"><polyline fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke" points="${vs.map((v, i) => `${i * 10},${26 - (v / m) * 24}`).join(' ')}"></polyline></svg>` }
/** Rows of bars: [label, [[value, colour, name]…], right side, previous value]. */
const hbars = (rows, fmt = num) => { const max = Math.max(...rows.map(r => Math.max(r[1].reduce((a, v) => a + v[0], 0), r[3] ?? 0)), 1); return `<div class="hb">${rows.map(([l, parts, right, prev]) => `<span class="one">${l}</span><div class="track">${parts.filter(v => v[0] > 0).map(([v, c, n]) => `<u title="${n}: ${fmt(v)}" style="width:${(v / max) * 94}%;background:${c}"></u>`).join('')}${!prev ? '' : `<em title="Previous period: ${fmt(prev)}" style="left:${(prev / max) * 94}%"></em>`}</div><span style="display:flex;gap:8px;align-items:center;justify-content:flex-end">${right}</span>`).join('')}</div>` }
const got = set => [[set.filter(q => q.stage < 3).length, GREY, 'No offer yet'], [set.filter(q => q.stage === 3 || q.stage === 4).length, VIOLET, 'Offer presented'], [reached(set, 5), GREEN, 'Paid']]
const GOT = [['No offer yet', GREY], ['Offer presented', VIOLET], ['Paid', GREEN]]
const euro = n => `${num(n)} €`
const groups = (k, names) => names.map(n => [n, NOW.filter(q => q[k] === n), BEFORE.filter(q => q[k] === n)])
const PLACES = groups('place', ['Iceland', 'New Zealand', 'Norway', 'Patagonia', 'Sweden', 'Unknown'].sort((a, b) => (a === 'Unknown') - (b === 'Unknown') || NOW.filter(q => q.place === b).length - NOW.filter(q => q.place === a).length))
const LENGTHS = groups('length', ['Day trip', 'Multi-day', 'Unknown'])
const kpi = (l, v, d, vs, c) => `<div class="tile" style="padding:14px"><span class="m s">${l}</span><b>${v}</b><span>${d}</span>${spark(vs, c)}</div>`
const paidShare = set => pc(reached(set, 5), set.length)
const KPIS = `<div class="kpis">${kpi('New inquiries', NOW.length, delta(change(NOW.length, BEFORE.length)), weekly(NOW, q => q.length), PHASES.New[0])}${kpi('Offers presented', reached(NOW, 3), delta(change(reached(NOW, 3), reached(BEFORE, 3))), weekly(NOW, q => reached(q, 3)), VIOLET)}${kpi('Paid', reached(NOW, 5), delta(change(reached(NOW, 5), reached(BEFORE, 5))), weekly(NOW, q => reached(q, 5)), GREEN)}${kpi('From new to paid', `${paidShare(NOW)}%`, delta(paidShare(NOW) - paidShare(BEFORE), ' pts'), weekly(NOW, q => pc(reached(q, 5), q.length) ?? 0), GREEN)}${kpi('Offers', euro(sum(NOW, 'offer')), delta(change(sum(NOW, 'offer'), sum(BEFORE, 'offer'))), weekly(NOW, q => sum(q, 'offer')), VIOLET)}${kpi('Deposits', euro(sum(NOW, 'deposit')), delta(change(sum(NOW, 'deposit'), sum(BEFORE, 'deposit'))), weekly(NOW, q => sum(q, 'deposit')), GREEN)}</div>`
const numbers = (name, title, on, body) => screen({ name, title, nav: 'numbers', group: 'numbers', crumbs: [['Numbers']], label: 'Only for the owner', h1: 'Numbers', sub: '23 IX – 22 XII vs 24 VI – 22 IX', acts: () => sel('Last 3 months', 'width:170px'), tab: [['Overview', 'Numbers', null, on === 0], ['Funnel', 'NumbersFunnel', null, on === 1], ['Per location', 'NumbersLocation', null, on === 2], ['Per trip length', 'NumbersLength', null, on === 3]], body: p => `${on === 0 ? KPIS : ''}${body(p)}<p class="m s">Mockup: invented sample data.</p>` })
const wide = (p, t, w = 760) => (p ? `<div style="overflow-x:auto;margin:0 -16px;padding:0 16px"><div style="width:${w}px">${t}</div></div>` : t)
const steps = STAGES.map((l, i) => ({ l, n: reached(NOW, i), b: reached(BEFORE, i), c: i ? pc(reached(NOW, i), reached(NOW, i - 1)) : null, cb: i ? pc(reached(BEFORE, i), reached(BEFORE, i - 1)) : null }))
const stageBars = hbars(steps.map(x => [x.l, [[x.n, PHASES[x.l][0], x.l]], `<b>${x.n}</b>${delta(change(x.n, x.b))}`, x.b]))
const changeBars = p => { const rows = steps.map(x => [x.l, change(x.n, x.b)]), m = Math.max(...rows.map(r => Math.abs(r[1]))); return `<div class="hb" style="grid-template-columns:128px minmax(0,1fr) auto">${rows.map(([l, v]) => `<span>${l}</span><div style="height:18px;position:relative;background:linear-gradient(#B9C6D2,#B9C6D2) 50% 0/1px 100% no-repeat"><div title="${l}: ${v}%" style="position:absolute;height:18px;width:${(Math.abs(v) / m) * 47}%;${v >= 0 ? 'left:50%;border-radius:0 4px 4px 0' : 'right:50%;border-radius:4px 0 0 4px'};background:${TONE[tone(v)]}"></div></div>${delta(v)}`).join('')}</div>` }
const lengthBars = hbars(LENGTHS.map(([l, n, b]) => [l, got(n), `<b>${n.length}</b>${delta(change(n.length, b.length))}`]))
const placeBars = hbars(PLACES.map(([l, n, b]) => [l, got(n), `<b>${n.length}</b>${delta(change(n.length, b.length))}`]))
const byWeek = p => chart('New inquiries', 'By the week they came in', lines(p, [[weekly(BEFORE, q => q.length), '#9AA8B5', 'previous period'], [weekly(NOW, q => q.length), PHASES.New[0], 'this period']]), [['This period', PHASES.New[0]], ['Previous period', '#9AA8B5']])
numbers('Numbers', 'Numbers — Overview', 0, p => `<div class="charts">${byWeek(p)}${chart('How far they got', 'Inquiries by the week they came in', columns(p, weekly(NOW, got)), GOT)}${chart('Deposits', 'EUR, by the week the inquiry came in', columns(p, weekly(NOW, q => [[sum(q, 'deposit'), GREEN, 'Deposits']]), euro))}${chart('Change by phase', 'Against the previous period', changeBars(p))}${chart('Where they want to fish', 'Inquiries per location, and how far they got', placeBars, GOT)}${chart('Trip length', 'Inquiries per trip length, and how far they got', lengthBars, GOT)}</div><p class="m s">Offers and deposits in EUR, at the rate frozen at the event.</p>`)
numbers('NumbersFunnel', 'Numbers — Funnel', 1, p => `<div class="charts">${chart('Funnel', 'How many reached each phase; the thin mark is the previous period', stageBars)}${chart('Conversion from the previous stage', 'The thin mark is the previous period', hbars(steps.slice(1).map(x => [x.l, [[x.c, PHASES[x.l][0], x.l]], `<b>${x.c}%</b>${delta(x.c - x.cb, ' pts')}`, x.cb]), v => `${v}%`))}</div>${wide(p, table([['Funnel', 28], ['Count', 12, 1], ['Previous', 12, 1], ['vs prev.', 16, 1], ['Conversion from previous stage', 32, 1]], steps.map(x => [phase(x.l), x.n, `<span class="m">${x.b}</span>`, delta(change(x.n, x.b)), x.c == null ? '—' : `${x.c}% &nbsp;${delta(x.c - x.cb, ' pts')}`])), 640)}`)
const heat = v => { const r = [['#F1F6FC', 0], ['#CCE3FD', 15], ['#9DC8F7', 35], ['#6AABF1', 55], ['#2370CD', 80]].filter(x => (v ?? 0) >= x[1]).pop()[0]; return `background:${r};color:${r === '#2370CD' ? '#fff' : '#0A2E4D'}` }
const heatmap = rows => `<div style="display:grid;grid-template-columns:104px repeat(5,minmax(0,1fr));gap:2px;font-size:12.5px;align-items:center"><span></span>${['Coll.', 'Wait.', 'Offer', 'Await.', 'Paid'].map(l => `<span class="m s" style="text-align:center">${l}</span>`).join('')}${rows.map(([l, n]) => `<span class="one">${l}</span>${[1, 2, 3, 4, 5].map(i => { const v = pc(reached(n, i), n.length); return `<span title="${l}: ${reached(n, i)} of ${n.length}" style="height:32px;display:flex;align-items:center;justify-content:center;border-radius:3px;${heat(v)}">${v == null ? '—' : `${v}%`}</span>` }).join('')}`).join('')}</div>`
const money = (rows, k, c, l) => hbars(rows.map(([n, a, b]) => [n, [[sum(a, k), c, l]], `<b>${euro(sum(a, k))}</b>${delta(change(sum(a, k), sum(b, k)))}`, sum(b, k)]), euro)
const BD = ['New', 'Coll.', 'Wait.', 'Offer', 'Await.', 'Paid', 'Offers €', 'Deposits €']
const split = (first, bars, rows) => p => `<div class="charts">${chart('Inquiries', 'And how far they got', bars, GOT)}${chart('Share that reached each phase', 'Of all new inquiries in the row; darker means more', heatmap(rows))}${chart('Offers', 'EUR; the thin mark is the previous period', money(rows, 'offer', VIOLET, 'Offers'))}${chart('Deposits', 'EUR; the thin mark is the previous period', money(rows, 'deposit', GREEN, 'Deposits'))}</div>${wide(p, table([[first, 20], ...BD.map(b => [b, 10, 1])], rows.map(([l, n]) => [l, ...STAGES.map((_, i) => String(reached(n, i))), euro(sum(n, 'offer')), euro(sum(n, 'deposit'))])))}`
numbers('NumbersLocation', 'Numbers — Per location', 2, split('Per location', placeBars, PLACES))
numbers('NumbersLength', 'Numbers — Per trip length', 3, split('Per trip length', lengthBars, LENGTHS))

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
${box('Phase badges', `<div class="acts">${Object.keys(PHASES).map(phase).join('')}</div><p class="m s">The name is always beside the colour. The same colours stand for the phases in the charts of Numbers.</p>`)}
${box('Stat tile', '<div class="tiles"><div class="tile"><span class="m s">Client price</span><b>3,960 NZD</b></div><div class="tile"><span class="m s">Deposits</span><b>1,030 €</b><span class="m s">EUR, rate frozen at the event</span></div></div>')}
${box('Better and worse (Numbers)', `<div class="acts">${delta(24)}${delta(0)}${delta(-8)}${delta(-35)}</div><p class="m s">Green: better · grey: no change · orange: down by up to 20% · red: down by more</p>`)}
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
