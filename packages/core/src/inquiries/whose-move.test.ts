/** Whose move an older Polish summary tells of (FA-A.47). The sentences are made up. */
import { describe, expect, it } from 'vitest'
import { isWaitingText, moveFromText } from './whose-move'

describe('moveFromText()', () => {
  it.each([
    'Czekać na odpowiedź klienta w sprawie dat.',
    'Poczekać, aż klientka wybierze termin.',
    'Czekamy na decyzję klienta.',
    'Zapytać o liczbę osób i czekać na jego odpowiedź.',
    'Klient ma podać datę przylotu.',
    'Klientka powinna potwierdzić liczbę osób.',
    'Poczekać na daty od klienta, potem zapytać przewodnika.',
  ])('waiting for the client: %s', text => {
    expect(moveFromText(text)).toBe('client')
    expect(isWaitingText(text)).toBe(true)
  })

  it.each([
    'Wysłać klientowi cenę za dwa dni.',
    'Odpisać klientce na pytanie o sprzęt.',
    'Czekać na odpowiedź przewodnika i wysłać klientowi cenę.',
    'Sprawdzić terminy, jak obiecaliśmy.',
  ])('ours: %s', text => {
    expect(moveFromText(text)).toBe('us')
    expect(isWaitingText(text)).toBe(false)
  })

  it.each([
    'Zapytać przewodnika i czekać na jego odpowiedź.',
    'Czekać na odpowiedź przewodnika.',
    'Sprawdzić dostępność w marcu.',
    'Przygotować ofertę.',
    '',
  ])('not clear: %s', text => expect(moveFromText(text)).toBeNull())

  it('no next step → not clear', () => expect(moveFromText(null)).toBeNull())
})
