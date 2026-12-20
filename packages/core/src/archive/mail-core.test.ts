import { expect, it } from 'vitest'
import { mailCore } from './mail'

it.each([
  ['the subject our webhook puts on top', '**Trip**\n\nHello there', 'Trip'],
  ['a quote right under "wrote:"', 'Hello there\n\nOn Sun, 6 Sep 2026, FA wrote:\n> Hi', null],
  ['"wrote:" broken into two lines', 'Hello there\n\nOn Sun, 6 Sep 2026 at 10:00, FjordAnglers\n<hello@fjordanglers.com> wrote:\n\n> Hi', null],
  ['a Polish quote', 'Hello there\n\nW dniu 6.09.2026 o 10:00, FA napisał(a):\n> Hi', null],
  ['Outlook', 'Hello there\n\n________________________________\nFrom: FA\nSent: Sunday', null],
])('two copies of a mail compare equal: %s', (_what, body, subject) => {
  expect(mailCore(body, subject)).toBe('hellothere')
})
