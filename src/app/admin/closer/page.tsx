// FA-S.02 — the Closer's SMS threads: list (open / handed over / taken over), one transcript, and
// tj's two controls (take over, stop the bot here). Reads through src/actions/closer.ts
// (requireAdmin); the only write is the take-over action, which emits closer.human_took_over.
import Link from 'next/link'
import { getCloserTranscript, listCloserThreads, type CloserThreadItem } from '@/actions/closer'
import type { CloserThreadState } from '@/lib/closer-sms/threads'
import { Card, CardContent } from '@/components/ui/card'
import { TakeoverButtons } from './TakeoverButtons'

export const metadata = { title: 'Closer — FjordAnglers Admin' }
export const dynamic = 'force-dynamic'

const STATE_LABEL: Record<CloserThreadState, string> = {
  open:        'Open',
  handed_over: 'Handed over',
  taken_over:  'Taken over',
}
const STATE_CLASS: Record<CloserThreadState, string> = {
  open:        'bg-emerald-50 text-emerald-700',
  handed_over: 'bg-amber-50 text-amber-700',
  taken_over:  'bg-slate-100 text-slate-600',
}

function time(iso: string | null): string {
  if (iso == null) return '—'
  return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function ThreadRow({ t, selected }: { t: CloserThreadItem; selected: boolean }) {
  return (
    <Link
      href={`/admin/closer?id=${t.inquiryId}`}
      className={`block px-4 py-3 border-b last:border-b-0 hover:bg-muted/50 ${selected ? 'bg-muted' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="f-body text-sm font-medium text-foreground">{t.firstName || '—'}</span>
        <span className={`text-[11px] f-body px-2 py-0.5 rounded-full ${STATE_CLASS[t.state]}`}>{STATE_LABEL[t.state]}</span>
      </div>
      <p className="text-xs f-body text-muted-foreground mt-0.5">
        {t.country ?? '—'} · {t.smsSent} SMS · {time(t.lastAt)}{t.reason != null ? ` · ${t.reason}` : ''}
      </p>
    </Link>
  )
}

const WHO_LABEL = { client: 'Client', bot: 'Bot', tj: 'FA', agent: 'E-mail agent', note: '' } as const

export default async function CloserPage({ searchParams }: { searchParams: Promise<{ id?: string; state?: string }> }) {
  const { id, state } = await searchParams
  const threads = await listCloserThreads()
  const shown = state === 'open' || state === 'handed_over' || state === 'taken_over' ? threads.filter(t => t.state === state) : threads
  const selected = threads.find(t => t.inquiryId === id) ?? null
  const transcript = selected != null ? await getCloserTranscript(selected.inquiryId) : []

  const filters: { key: string | undefined; label: string }[] = [
    { key: undefined, label: `All ${threads.length}` },
    ...(['open', 'handed_over', 'taken_over'] as const).map(k => ({ key: k, label: `${STATE_LABEL[k]} ${threads.filter(t => t.state === k).length}` })),
  ]

  return (
    <div className="px-6 lg:px-10 py-8 lg:py-10 max-w-[1200px]">
      <div className="mb-6">
        <p className="text-[11px] uppercase tracking-[0.22em] mb-1 f-body text-muted-foreground">FjordAnglers Admin</p>
        <h1 className="text-foreground text-3xl font-bold f-display">Closer</h1>
        <p className="text-sm f-body mt-1 text-muted-foreground">
          SMS threads the night bot has worked on (last 30 days). Take over when you answer the client yourself;
          stop to silence the bot in one thread. Either way the bot never writes in that thread again.
        </p>
      </div>

      <div className="flex gap-2 mb-4 flex-wrap">
        {filters.map(f => (
          <Link
            key={f.label}
            href={f.key == null ? '/admin/closer' : `/admin/closer?state=${f.key}`}
            className={`text-xs f-body px-3 py-1 rounded-full border ${state === f.key || (f.key == null && state == null) ? 'bg-foreground text-background' : 'text-muted-foreground'}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6">
        <Card>
          <CardContent className="p-0">
            {shown.length === 0
              ? <p className="px-4 py-6 text-sm f-body text-muted-foreground">No threads.</p>
              : shown.map(t => <ThreadRow key={t.inquiryId} t={t} selected={t.inquiryId === selected?.inquiryId} />)}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5 pb-5 px-5">
            {selected == null ? (
              <p className="text-sm f-body text-muted-foreground">Pick a thread.</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div>
                    <p className="f-display text-lg font-bold text-foreground">{selected.firstName}</p>
                    <p className="text-xs f-body text-muted-foreground">
                      {STATE_LABEL[selected.state]}{selected.optedOut ? ' · opted out of SMS' : ''} ·{' '}
                      <Link className="underline" href={`/admin/inquiries/${selected.inquiryId}`}>inquiry card</Link>
                    </p>
                  </div>
                  {selected.state !== 'taken_over' && <TakeoverButtons inquiryId={selected.inquiryId} />}
                </div>
                <ol className="space-y-3">
                  {transcript.map((l, i) => l.who === 'note' ? (
                    <li key={i} className="text-[11px] f-body text-muted-foreground italic">{time(l.at)} · {l.text}</li>
                  ) : (
                    <li key={i} className={`max-w-[80%] rounded-lg px-3 py-2 ${l.who === 'client' ? 'bg-muted' : 'bg-sky-50 ml-auto'}`}>
                      <p className="text-[11px] f-body text-muted-foreground mb-0.5">
                        {WHO_LABEL[l.who]} · {l.channel ?? ''} · {time(l.at)}
                      </p>
                      <p className="text-sm f-body text-foreground whitespace-pre-wrap">{l.text}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
