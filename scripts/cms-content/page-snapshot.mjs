#!/usr/bin/env node
/**
 * FA-7.16 — what a public page says, for a before/after comparison (the method tj approved in FA-7.11,
 * 2026-12-15): visible text, links, image sources and alts, form fields, title, meta description,
 * canonical, Open Graph, JSON-LD. Framework-generated ids and markup are not compared.
 *
 *   node scripts/cms-content/page-snapshot.mjs <out dir> <base url> <path> [path …]
 *
 * One JSON file per path (and `sitemap.xml` as a sorted list of URLs when it is asked for). Requests are
 * anonymous and never follow a redirect: the status and the Location are part of the snapshot. Only a
 * local base URL is accepted — this never runs against production.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'

const [outDir, base, ...paths] = process.argv.slice(2)
if (outDir == null || base == null || paths.length === 0) {
  console.error('usage: page-snapshot.mjs <out dir> <base url> <path> [path …]')
  process.exit(1)
}
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) {
  console.error(`page-snapshot: ${base} is not a local address — refused`)
  process.exit(1)
}

const squash = s => (s ?? '').replace(/\s+/g, ' ').trim()

/** JSON with object keys sorted, so two equal JSON-LD blocks print the same. */
function sorted(v) {
  if (Array.isArray(v)) return v.map(sorted)
  if (v != null && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])]))
  return v
}

function snapshot(html) {
  const { document } = new JSDOM(html).window
  const meta = sel => document.querySelector(sel)?.getAttribute('content') ?? null
  const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => {
    try { return sorted(JSON.parse(s.textContent ?? '')) } catch { return { unparsable: s.textContent } }
  })
  const og = Object.fromEntries([...document.querySelectorAll('meta[property^="og:"]')]
    .map(m => [m.getAttribute('property'), m.getAttribute('content')]).sort())
  for (const el of document.querySelectorAll('script, style, noscript, template')) el.remove()
  const body = document.body
  return {
    title: squash(document.title),
    description: meta('meta[name="description"]'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    robots: meta('meta[name="robots"]'),
    og,
    jsonLd,
    text: squash(body?.textContent),
    links: [...(body?.querySelectorAll('a[href]') ?? [])].map(a => `${a.getAttribute('href')} | ${squash(a.textContent)}`),
    images: [...(body?.querySelectorAll('img') ?? [])].map(i => `${i.getAttribute('src')} | ${i.getAttribute('alt')}`),
    fields: [...(body?.querySelectorAll('input, select, textarea, button') ?? [])].map(f =>
      [f.tagName.toLowerCase(), f.getAttribute('type'), f.getAttribute('name'), f.getAttribute('value'), f.getAttribute('placeholder'),
        f.getAttribute('aria-label'), f.tagName === 'BUTTON' ? squash(f.textContent) : null].map(x => x ?? '').join(' | ')),
  }
}

mkdirSync(outDir, { recursive: true })
for (const path of paths) {
  const res = await fetch(new URL(path, base), { redirect: 'manual', headers: { 'user-agent': 'fa-716-page-snapshot' } })
  const body = await res.text()
  const head = { path, status: res.status, location: res.headers.get('location') }
  const out = path === '/sitemap.xml'
    ? { ...head, urls: [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).sort() }
    : { ...head, ...(res.status === 200 ? snapshot(body) : {}) }
  const file = join(outDir, `${path.replace(/^\//, '').replace(/[^a-z0-9.-]+/gi, '_') || 'home'}.json`)
  writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`)
  console.log(`${String(res.status).padEnd(4)} ${path}${head.location ? ` → ${head.location}` : ''}`)
}
