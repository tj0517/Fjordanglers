/**
 * The FAQ of every guide profile (tj, 2026-12-30): one set for all, about booking through FjordAnglers.
 * What differs per trip (gear, months, cancellation) is on the trip's page.
 */
import type { FaqEntry } from '@/components/site/faq'

export const GUIDE_FAQ: readonly FaqEntry[] = [
  { question: 'How do I book this guide?', answer: 'Open a trip page and send us your dates, group size and what you want to catch. We check with the guide and come back with availability and a price. Asking costs nothing.' },
  { question: 'When do I pay?', answer: 'You pay a deposit once the dates are confirmed. The rest you pay directly to your guide.' },
  { question: 'Is gear included?', answer: 'It depends on the trip. Each trip page says what is included and what to bring. If you are missing something, tell us when you ask.' },
  { question: 'Can beginners join?', answer: 'Tell us how much you have fished when you ask. We check with the guide that the trip suits you, and suggest another one if it does not.' },
  { question: 'Will I catch fish?', answer: 'Nobody can promise that in wild water. The guide picks the place and the method for the day, the weather and the season.' },
]
