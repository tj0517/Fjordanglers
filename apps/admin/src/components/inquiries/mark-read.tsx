'use client'

import { useEffect } from 'react'
import { markRead } from '@/actions/inquiries'

/**
 * Puts out the dot of the person who has this card on the screen, up to the newest message it shows. An
 * effect, because only a browser that really shows the page runs it: a prefetch does not.
 */
export function MarkRead({ inquiryId, seenThrough }: { inquiryId: string; seenThrough: string }) {
  useEffect(() => {
    // A failure leaves the dot lit, which is true to the list; the next opening tries again.
    markRead({ inquiryId, seenThrough }).catch(() => {})
  }, [inquiryId, seenThrough])
  return null
}
