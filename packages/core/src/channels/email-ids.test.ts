import { describe, expect, it } from 'vitest'
import { headerLine, normalizeMessageId, parseMessageIds, replyHeaders, replySubject, sameThreadSubject, threadSubjectOf, trimReferences } from './email-ids'

describe('message ids', () => {
  it('accepts one well-formed id, with or without brackets', () => {
    expect(normalizeMessageId(' <a@b.c> ')).toBe('<a@b.c>')
    expect(normalizeMessageId('0102-x@eu-west-1.amazonses.com')).toBe('<0102-x@eu-west-1.amazonses.com>')
  })

  it.each([[null], [42], [''], ['<a b@c>'], ['<a@b>\r\nBcc: x@y.z'], ['<a@b> <c@d>'], [`<${'x'.repeat(600)}@b>`]])('refuses %j', raw => {
    expect(normalizeMessageId(raw)).toBeNull()
  })

  it('reads a References value as a string or a list, in order, each id once, junk dropped', () => {
    expect(parseMessageIds('<a@x>\r\n <b@x>  <a@x> junk')).toEqual(['<a@x>', '<b@x>'])
    expect(parseMessageIds(['<a@x>', 'nope nope', 7, '<b@x>'])).toEqual(['<a@x>', '<b@x>'])
    expect(parseMessageIds(undefined)).toEqual([])
  })

  it('trims a long chain to its root and its newest ids', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `<${i}@x>`)
    const trimmed = trimReferences(ids)
    expect(trimmed).toHaveLength(12)
    expect(trimmed[0]).toBe('<0@x>')
    expect(trimmed.slice(1)).toEqual(ids.slice(19))
    expect(trimReferences(['<a@x>', '<b@x>'])).toEqual(['<a@x>', '<b@x>'])
  })

  it('builds reply headers that end with the parent; none without a parent', () => {
    expect(replyHeaders('<c@x>', ['<a@x>', '<b@x>', '<c@x>'])).toEqual({ 'In-Reply-To': '<c@x>', References: '<a@x> <b@x> <c@x>' })
    expect(replyHeaders('<c@x>', [])).toEqual({ 'In-Reply-To': '<c@x>', References: '<c@x>' })
    expect(replyHeaders(null, ['<a@x>'])).toEqual({})
    expect(replyHeaders('bad id\r\nX: 1', ['<a@x>'])).toEqual({})
  })
})

describe('thread subject', () => {
  it.each([
    ['Re: Iceland, August: your inquiry is with us', 'Iceland, August: your inquiry is with us'],
    ['RE: re: Fwd: AW: SV: Odp: Trip', 'Trip'],
    ['Re[2]: Trip', 'Trip'],
    ['  Trip\r\n to Iceland ', 'Trip to Iceland'],
    ['Regarding the trip', 'Regarding the trip'],
    ['Re:', ''],
    [null, ''],
  ])('%j → %j', (subject, base) => {
    expect(threadSubjectOf(subject)).toBe(base)
  })

  it('a reply is "Re: " + the thread subject, never doubled', () => {
    expect(replySubject('Trip')).toBe('Re: Trip')
    expect(replySubject('Re: RE: Trip')).toBe('Re: Trip')
  })

  it('compares subjects by their thread', () => {
    expect(sameThreadSubject('RE: trip', 'Trip')).toBe(true)
    expect(sameThreadSubject('Trip two', 'Trip')).toBe(false)
  })

  it('headerLine makes one line', () => {
    expect(headerLine('a\r\nb\tc')).toBe('a b c')
  })
})
