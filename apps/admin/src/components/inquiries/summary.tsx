import type { InquiryCard } from '@fa/core/inquiries/card'
import { EYEBROW } from '@/components/ui/controls'

/** What the AI wrote, in Polish; a part it left empty is not shown. */
export function Summary({ summary }: { summary: NonNullable<InquiryCard['summary']> }) {
  const parts = [
    { label: 'Agreed', items: summary.agreed },
    { label: 'Missing', items: summary.missing },
    { label: 'Next step', items: summary.nextStep == null ? [] : [summary.nextStep] },
  ].filter(part => part.items.length > 0)

  return (
    <section aria-label="Summary" className="flex flex-col gap-3 rounded-card border border-line bg-background p-3.5 text-primary lg:p-4">
      <div>
        <h2 className={EYEBROW}>Summary</h2>
        <p className="mt-1 break-words font-medium">{summary.headline}</p>
      </div>
      {parts.length > 0 && (
        <dl className="grid gap-2 text-[13.5px] lg:grid-cols-3 lg:gap-6">
          {parts.map(({ label, items }) => (
            <div key={label} className="min-w-0">
              <dt className="text-muted">{label}</dt>
              <dd className="break-words">{items.join('; ')}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
