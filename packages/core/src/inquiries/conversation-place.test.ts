/** Which messages of a screenshot are in the conversation already, and in what order the new ones stand (FA-A.37). */
import { describe, expect, it } from 'vitest'
import type { ConfirmedMessage } from '@fa/db/shared/conversation-screens'
import { knownAmong, momentOf, placeNew, type StoredMessage } from './conversation-place'

const m = (time: string, text: string, over: Partial<ConfirmedMessage> = {}): ConfirmedMessage => ({ from: 'client', text, day: '2026-12-10', time, check: false, cut: false, ...over })
const saved = (time: string, text: string, over: Partial<StoredMessage> = {}): StoredMessage => ({ from: 'client', text, at: momentOf({ day: '2026-12-10', time }), ...over })
const LONG = 'We are three friends looking for sea trout.'

it('screenshot times are Warsaw times, in winter and in summer', () => {
  expect(new Date(momentOf({ day: '2026-12-10', time: '14:02' })).toISOString()).toBe('2026-12-10T13:02:00.000Z')
  expect(new Date(momentOf({ day: '2026-07-10', time: '14:02' })).toISOString()).toBe('2026-07-10T12:02:00.000Z')
})

describe('there already', () => {
  it.each<[string, ConfirmedMessage, StoredMessage, boolean]>([
    ['the same', m('14:02', LONG), saved('14:02', LONG), true],
    ['other spaces and capitals', m('14:02', LONG), saved('14:02', LONG.toUpperCase().replace(' ', '\n')), true],
    ['a phone in another time zone', m('14:02', LONG), saved('02:02', LONG), true],
    ['the day was counted wrong', m('14:02', LONG, { day: '2026-12-15', check: true }), saved('14:02', LONG), true],
    ['the visible part of one cut off', m('14:02', 'friends looking for sea trout.', { cut: true }), saved('14:02', LONG), true],
    ['saved cut off, now read whole', m('14:02', LONG), saved('14:02', 'friends looking for sea trout.'), true],
    ['from the other side', m('14:02', LONG, { from: 'us' }), saved('14:02', LONG), false],
    ['the same words weeks later', m('14:02', LONG, { day: '2026-12-25' }), saved('14:02', LONG), false],
    ['"ok" of another minute', m('14:02', 'ok'), saved('14:09', 'ok'), false],
    ['"ok" of the same minute', m('14:02', 'ok'), saved('14:02', 'ok'), true],
  ])('%s', (_name, read, stored, there) => {
    expect(knownAmong([read], [stored])).toEqual(there ? [0] : [])
  })

  it('one stored message answers for one read message', () => {
    expect(knownAmong([m('14:02', 'ok'), m('14:02', 'ok')], [saved('14:02', 'ok')])).toEqual([0])
  })
})

describe('the order', () => {
  it('messages of one minute keep the order of the screenshot, also after one that is stored', () => {
    const placed = placeNew([m('14:02', LONG), m('14:02', 'Ok'), m('14:02', 'Thank you')], [saved('14:02', LONG)])
    expect(placed.map(p => [p.text, p.at])).toEqual([['Ok', '2026-12-10T13:02:01.000Z'], ['Thank you', '2026-12-10T13:02:02.000Z']])
  })

  it('a corrected date moves the message', () => {
    expect(placeNew([m('10:00', 'later'), m('09:00', 'earlier')], []).map(p => p.text)).toEqual(['earlier', 'later'])
  })
})
