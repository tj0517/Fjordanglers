'use client'

import { useEffect, useRef } from 'react'
import { markRead } from '@/actions/inquiries'
import { useMarkRead } from '@/components/read-marks'

/**
 * Puts out the dot of the person who has this card on the screen, up to the newest message it shows. An
 * effect, because only a browser that really shows the page runs it.
 */
export function MarkRead({ inquiryId, seenThrough }: { inquiryId: string; seenThrough: string }) {
  const mark = useMarkRead()
  // Once per card and newest message; in development React runs an effect twice.
  const sent = useRef('')
  useEffect(() => {
    const key = `${inquiryId} ${seenThrough}`
    if (sent.current === key) return
    sent.current = key
    mark(inquiryId, seenThrough)
    // A failure leaves the dot lit, which is true to the list; the next opening tries again.
    markRead({ inquiryId, seenThrough }).catch(() => mark(inquiryId, null))
  }, [inquiryId, seenThrough, mark])
  return null
}
