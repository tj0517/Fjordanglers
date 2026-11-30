/**
 * "Prefer to talk? Write to us on WhatsApp" — the second way in, for the visitor who would
 * rather talk than fill a form. The desktop card shows it under its CTA; on a phone, where the
 * page has no card (FA-1.99, D5), step 1 of the form shows it under "Next".
 */

import { LINE, MUTED, NAVY } from '@/components/site/ui'

export default function WhatsAppLine({ url, className = '' }: { url: string | null; className?: string }) {
  if (url == null) return null
  return (
    <p className={`border-t pt-3 text-center text-[12.5px] ${className}`} style={{ color: MUTED, borderColor: LINE }} data-testid="whatsapp-line">
      Prefer to talk?{' '}
      <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2" style={{ color: NAVY }}>
        Write to us on WhatsApp
      </a>
    </p>
  )
}
