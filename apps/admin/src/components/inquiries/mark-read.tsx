'use client'

import { useEffect, useRef } from 'react'
import { markRead } from '@/actions/inquiries'

/**
 * Puts out the dot of the person who has this card on the screen, up to the newest message it shows. An
 * effect, because only a browser that really shows the page runs it: a prefetch does not.
 */
export function MarkRead({ inquiryId, seenThrough }: { inquiryId: string; seenThrough: string }) {
  // Once per card and newest message. In development React runs an effect twice; the second call's answer
  // arrived after a click on "Inquiries" and brought the browser back to the card (FA-A.32, e2e).
  const sent = useRef('')
  useEffect(() => {
    const key = `${inquiryId} ${seenThrough}`
    if (sent.current === key) return
    sent.current = key
    // A failure leaves the dot lit, which is true to the list; the next opening tries again.
    markRead({ inquiryId, seenThrough }).catch(() => {})
  }, [inquiryId, seenThrough])
  return null
}
