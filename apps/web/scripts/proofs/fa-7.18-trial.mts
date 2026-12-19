/**
 * FA-7.18 — trial on the real model: what the e-mail agent writes, and what the judge says, for three
 * invented inquiries with no offer from /iceland/* pages. NOTHING IS SENT AND NOTHING IS STORED.
 *
 *   ANTHROPIC_API_KEY=… npx tsx --tsconfig scripts/proofs/tsconfig.proof.json \
 *     scripts/proofs/fa-7.18-trial.mts <knowledge.json>
 *
 *   --dry (after the file): build and print the three conversations and the prompt sizes, call nothing.
 *
 * <knowledge.json> is made by a read-only SELECT of the active `instructions`, `tone` and Iceland
 * `destination` entries plus the two pages' `h1` (never committed): { entries: KnowledgeEntry[],
 * pages: { "<hub>/<slug>": "<h1>" } }.
 *
 * Built from the app's own pieces, so the trial is the path an inquiry takes:
 *   - the conversation: `assembleConversation`, called as `draftReply` calls it for an inquiry with
 *     no offer since FA-7.18 (the page's title as the trip-page hint, the picked option);
 *   - the prompt: `buildDraftPrompt` with the context `draftReply` builds (no guide assigned);
 *   - the model and max_tokens: read from packages/core/src/ai/draft-reply.ts itself, so they cannot drift;
 *   - the e-mail: `extractEmail`; the verdict: `judgeReply`, then `decideFromVerdict`.
 * The daily cap is not part of the trial (it only counts sends).
 *
 * Safety: the only variable this script needs is ANTHROPIC_API_KEY, and it never prints it. Before
 * any app module loads, every database, Stripe and Resend variable is OVERWRITTEN with a dead local
 * placeholder (whatever the shell had), so no code path can reach a database or send an e-mail; and
 * no module that writes or sends (draft-reply, auto-send, messages/send) is imported.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

// ── Dead placeholders, set before any app import (env.ts validates on load). ──
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL:           'http://127.0.0.1:9',
  NEXT_PUBLIC_SUPABASE_ANON_KEY:      'trial-placeholder',
  SUPABASE_SERVICE_ROLE_KEY:          'trial-placeholder',
  SUPABASE_DB_URL:                    'postgresql://trial:trial@127.0.0.1:9/trial',
  STRIPE_SECRET_KEY:                  'sk_test_trial_placeholder',
  STRIPE_WEBHOOK_SECRET:              'whsec_trial_placeholder',
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_trial_placeholder',
  NEXT_PUBLIC_APP_URL:                'http://localhost:3420',
  RESEND_API_KEY:                     're_trial_placeholder',
  RESEND_DEV_FAKE:                    '1',
})

const DRY = process.argv.includes('--dry')
if (!DRY && !process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set. Nothing was called.')
  process.exit(1)
}
const knowledgePath = process.argv[2]
if (!knowledgePath) {
  console.error('Usage: … fa-7.18-trial.mts <knowledge.json>')
  process.exit(1)
}

const { default: Anthropic } = await import('../../../../packages/core/node_modules/@anthropic-ai/sdk/index.mjs')
const { assembleConversation } = await import('@fa/core/ai/extract-trip')
const { buildDraftPrompt, extractEmail } = await import('@fa/core/ai/draft-reply-prompt')
const { judgeReply } = await import('@fa/core/ai/judge-reply')
const { decideFromVerdict } = await import('@fa/core/ai/auto-send-guards')
const { composeBriefMessage, requestedDatesFromBrief, wadingSpeciesLines } = await import('@fa/core/inquiries/brief')
const { briefSchema } = await import('@fa/core/inquiries/brief-schema')
type KnowledgeEntry = import('@fa/core/ai/knowledge').KnowledgeEntry

// ── The model call exactly as draftReply makes it (read from its source). ──
const here = dirname(fileURLToPath(import.meta.url))
const draftSource = readFileSync(resolve(here, '../../../../packages/core/src/ai/draft-reply.ts'), 'utf8')
const MODEL = /model:\s*'([^']+)'/.exec(draftSource)?.[1]
const MAX_TOKENS = Number(/max_tokens:\s*(\d+)/.exec(draftSource)?.[1])
if (!MODEL || !Number.isFinite(MAX_TOKENS)) throw new Error('could not read the model / max_tokens from draft-reply.ts')

// ── Knowledge: what loadKnowledge returns for country Iceland and no guide. ──
const file = JSON.parse(readFileSync(knowledgePath, 'utf8')) as { entries: KnowledgeEntry[]; pages: Record<string, string> }
const instructions = file.entries.find(e => e.kind === 'instructions')
if (!instructions) throw new Error('no instructions entry in the knowledge file')
const entries = file.entries.filter(e =>
  e.kind === 'tone' || (e.kind === 'destination' && e.country?.toLowerCase() === 'iceland'))
if (file.entries.some(e => e.kind === 'guide')) throw new Error('the knowledge file has a guide entry: no guide is assigned in this trial')

// ── Three invented inquiries, as each form files them (no client data). ──
interface TrialInquiry {
  label: string; anglerName: string; pageSlug: string; selectedOption: string | null
  message: string; requestedDates: string[]; partySize: number; brief: unknown
}

const salmonBrief = briefSchema.parse({
  dates_mode: 'flexible', flex_month: '2027-07', days: 1, anglers: 2, non_anglers: 0,
  skill_level: 3, wading: 'some', species: ['Atlantic salmon'],
})

const INQUIRIES: TrialInquiry[] = [
  {
    label: '1 · salmon-day (inquiry form), 2 anglers, July',
    anglerName: 'Tom Trial', pageSlug: 'iceland/salmon-day', selectedOption: 'Premium salmon day',
    message: composeBriefMessage('', salmonBrief), requestedDates: requestedDatesFromBrief(salmonBrief),
    partySize: 2, brief: salmonBrief,
  },
  {
    label: '2 · multi-day (Plan your trip), 4 anglers, August',
    anglerName: 'Mia Trial', pageSlug: 'iceland/multi-day', selectedOption: null,
    message: [
      'Date window: Flexible — August 2027', 'Days of fishing: 4–7 days', 'Experience: Some experience',
      ...wadingSpeciesLines({ wading: 'some', species: ['Brown trout', 'Arctic char'] }),
    ].join('\n'),
    requestedDates: [], partySize: 4, brief: null,
  },
  {
    label: '3 · multi-day (Plan your trip), 4 anglers + 1 not fishing, June 2028',
    anglerName: 'Ola Trial', pageSlug: 'iceland/multi-day', selectedOption: null,
    message: [
      'Date window: Flexible — June 2028', 'Days of fishing: More than 7 days', 'Not fishing: 1', 'Experience: Experienced',
      ...wadingSpeciesLines({ wading: 'easy', species_any: true }),
      'Where to stay: Lodge, arranged by the guide',
    ].join('\n'),
    requestedDates: [], partySize: 4, brief: null,
  },
]

const client = DRY ? null : new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

console.log(`FA-7.18 trial · model ${MODEL} · max_tokens ${MAX_TOKENS} · knowledge: ${[instructions, ...entries].map(e => `${e.kind}${e.country ? `:${e.country}` : ''}`).join(', ')}`)
console.log('Nothing is sent and nothing is stored.\n')

for (const inq of INQUIRIES) {
  const title = file.pages[inq.pageSlug]
  if (!title) throw new Error(`no page title for ${inq.pageSlug} in the knowledge file`)

  const conversation = assembleConversation(
    inq.anglerName, inq.message, inq.requestedDates, inq.partySize, title, [], null, 'web_form',
    { brief: inq.brief, selectedOption: inq.selectedOption },
  )
  const prompt = buildDraftPrompt(
    { counterpart: 'angler', channel: 'email', status: 'new', guideName: null },
    instructions.body, entries, conversation,
  )

  if (client == null) {
    console.log(`DRY · ${inq.label}\n${conversation}\nprompt: ${prompt.length} chars, contains "Your trip": ${prompt.includes('Your trip')}\n`)
    continue
  }
  const response = await client.messages.create({ model: MODEL, max_tokens: MAX_TOKENS, messages: [{ role: 'user', content: prompt }] })
  const block = response.content[0]
  if (block?.type !== 'text') throw new Error('unexpected response type from the model')
  const { body: draft, issue } = extractEmail(block.text)

  console.log('='.repeat(100))
  console.log(`INQUIRY ${inq.label}`)
  console.log('-'.repeat(100))
  console.log(conversation)
  console.log('-'.repeat(100))
  console.log(`DRAFT${issue != null ? ` (format issue: ${issue} — would be held for the admin, no judge)` : ''}:`)
  console.log(draft)
  console.log('-'.repeat(100))
  if (issue != null) continue

  const judged = await judgeReply(conversation, draft, [instructions, ...entries], process.env.ANTHROPIC_API_KEY)
  const decision = decideFromVerdict(judged, draft)
  console.log(`JUDGE: send=${judged.send} score=${judged.score} flags=${JSON.stringify(judged.client_flags)}`)
  console.log(`  reasons: ${JSON.stringify(judged.reasons)}`)
  if (judged.evidence.length > 0) console.log(`  evidence: ${JSON.stringify(judged.evidence)}`)
  console.log(`DECISION: ${decision.send ? 'would SEND (before the daily cap)' : 'would HOLD as a draft for the admin'} · ${JSON.stringify(decision.reasons)}`)
}
