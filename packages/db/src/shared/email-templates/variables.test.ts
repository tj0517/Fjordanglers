import { describe, expect, it } from 'vitest'
import { EMAIL_VARIABLES, fillLine, fillParagraphs, fillParts, fillText, variableProblem } from './variables'

const ALL = {
  firstName: 'William', tripTitle: 'Multi-day fly fishing, Iceland', replyBy: 'Wednesday, 23 December',
  guideName: 'Andri', dates: '12–16 August 2027', ref: 'FA-7548', country: 'Iceland',
  reviewLink: 'https://www.trustpilot.com/review/fjordanglers.com',
}

describe('fillText — every variable has a value', () => {
  it('puts the values in', () => {
    expect(fillText('Thanks, {firstName}. Your {country} trip is in good hands.', ALL))
      .toBe('Thanks, William. Your Iceland trip is in good hands.')
    expect(fillText('{country}, {dates}: your inquiry is with us', ALL))
      .toBe('Iceland, 12–16 August 2027: your inquiry is with us')
  })

  it('knows all eight variables', () => {
    expect(fillText(EMAIL_VARIABLES.map(name => `{${name}}`).join(' | '), ALL))
      .toBe('William | Multi-day fly fishing, Iceland | Wednesday, 23 December | Andri | 12–16 August 2027 | FA-7548 | Iceland | https://www.trustpilot.com/review/fjordanglers.com')
  })

  it('keeps a value on one line', () => {
    expect(fillText('Hi {firstName},', { firstName: 'Anna\r\nBcc: someone@example.test' })).toBe('Hi Anna Bcc: someone@example.test,')
  })

  it('leaves the rest of the text exactly as written', () => {
    expect(fillText('Dates, waters, etc., and more.  Two spaces stay. {firstName}', ALL))
      .toBe('Dates, waters, etc., and more.  Two spaces stay. William')
  })
})

describe('fillText — a variable without a value leaves no hole and no bracket', () => {
  it.each([
    ['Thanks, {firstName}. Your {country} trip is in good hands.', { ...ALL, firstName: '' }, 'Thanks. Your Iceland trip is in good hands.'],
    ['Thanks, {firstName}. Your {country} trip is in good hands.', { ...ALL, country: null }, 'Thanks, William. Your trip is in good hands.'],
    ['Thanks, {firstName}. Your {country} trip is in good hands.', {}, 'Thanks. Your trip is in good hands.'],
    ["I've passed your request to our guides in {country}. You'll hear back by {replyBy}.", { replyBy: 'Friday' }, "I've passed your request to our guides. You'll hear back by Friday."],
    ['You will hear back by {replyBy}.', {}, 'You will hear back.'],
    ['{country}, {dates}: your inquiry is with us', { country: 'Iceland' }, 'Iceland: your inquiry is with us'],
    ['{country}, {dates}: your inquiry is with us', { dates: '12 January 2027' }, '12 January 2027: your inquiry is with us'],
    ['{country}, {dates}: your inquiry is with us', {}, 'Your inquiry is with us'],
    ['Your booking for {tripTitle} is now confirmed.', {}, 'Your booking is now confirmed.'],
    ["Great news: we've confirmed availability for {tripTitle}. To secure it, pay below.", {}, "Great news: we've confirmed availability. To secure it, pay below."],
    ['Secure your booking, {firstName}.', {}, 'Secure your booking.'],
    ['Hi {firstName}, great news.', {}, 'Hi, great news.'],
    ['Hello {firstName}', {}, 'Hello'],
    ['In {country}, we fish early.', {}, 'We fish early.'],
    ['A price is ready. {firstName}, see you soon.', {}, 'A price is ready. See you soon.'],
    ['Your trip to {country} with {guideName} is set.', {}, 'Your trip is set.'],
    ['{firstName}', {}, ''],
  ])('%s', (text, values, expected) => {
    const filled = fillText(text, values)
    expect(filled).toBe(expected)
    expect(filled).not.toMatch(/[{}]| {2}| [.,:;!?]/)
  })

  it('treats a name that is not a variable the same way', () => {
    expect(fillText('Thanks, {foo}. See you in {bar}.', ALL)).toBe('Thanks. See you.')
  })
})

describe('fillParts', () => {
  it('marks what came from a variable', () => {
    expect(fillParts('Back by {replyBy}.', ALL)).toEqual([
      { text: 'Back by ' }, { text: 'Wednesday, 23 December', variable: 'replyBy' }, { text: '.' },
    ])
  })
})

describe('fillLine and fillParagraphs', () => {
  it('a line stays a line', () => {
    expect(fillLine('Booking\nconfirmed — {tripTitle}', ALL)).toBe('Booking confirmed — Multi-day fly fishing, Iceland')
  })

  it('paragraphs are split by an empty line; an empty one is left out', () => {
    const paragraphs = fillParagraphs('Hello {firstName}.\n\n{guideName}\n\nLast one,\nin two lines.', { firstName: 'William' })
    expect(paragraphs.map(parts => parts.map(p => p.text).join(''))).toEqual(['Hello William.', 'Last one,\nin two lines.'])
  })
})

describe('variableProblem', () => {
  it('finds nothing wrong with the variables', () => {
    expect(variableProblem('Thanks, {firstName}. {country} {dates} {ref} {tripTitle} {replyBy} {guideName}')).toBeNull()
    expect(variableProblem('No variables at all.')).toBeNull()
  })

  it.each(['{foo}', 'Hi {FirstName}', 'Hi { firstName }', 'Hi {}', 'Hi {first name}'])('RED: %s is an unknown variable', (text) => {
    expect(variableProblem(text)).toMatch(/^Unknown variable \{/)
  })

  it.each(['Hi {firstName', 'Hi firstName}', 'A lone { here'])('RED: %s has a bracket without a variable', (text) => {
    expect(variableProblem(text)).toMatch(/^A curly bracket without a variable/)
  })
})
