import type { InquiryCard } from '@fa/core/inquiries/card'

const H2 = 'mt-8 mb-2 text-foreground text-lg font-bold f-display'

/** What the AI wrote, in Polish; a part it left empty is not shown. */
export function Summary({ summary }: { summary: NonNullable<InquiryCard['summary']> }) {
  const parts = [
    { label: 'Agreed', items: summary.agreed },
    { label: 'Missing', items: summary.missing },
    { label: 'Next step', items: summary.nextStep == null ? [] : [summary.nextStep] },
  ].filter(part => part.items.length > 0)

  return (
    <section aria-label="Summary">
      <h2 className={H2}>Summary</h2>
      <p className="text-sm f-body text-foreground break-words">{summary.headline}</p>
      {parts.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm f-body text-foreground">
          {parts.map(({ label, items }) => (
            <li key={label} className="break-words"><span className="text-foreground/55">{label}:</span> {items.join('; ')}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
