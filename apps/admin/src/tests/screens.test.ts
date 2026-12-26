/** Which screen the panel shows and what it keeps (FA-A.43), without a browser. In a browser: e2e/built/screens.spec.ts. */
import { describe, expect, it } from 'vitest'
import { KEPT_MAX, KEPT_MS, NOTHING_YET, placeOf, screensAfter, type ScreenEvent, type ScreensState } from '@/lib/screens'

const V1 = 'v1'
const V2 = 'v2'
const untouched = { any: false, edited: false }
const LIST = placeOf('/inquiries', '')
const CARD = placeOf('/inquiries/a', '')
const EDITOR = placeOf('/blog/new', '')

const visit = (place = LIST, version = V1, now = 0): ScreenEvent => ({ type: 'visit', place, version, now })
const arrived = (id: string, place = LIST, over: Partial<Extract<ScreenEvent, { type: 'arrived' }>> = {}): ScreenEvent =>
  ({ type: 'arrived', id, place, node: id, drawnAt: V1, version: V1, now: 0, touched: untouched, ...over })
const run = (events: ScreenEvent[], from: ScreensState = NOTHING_YET) => events.reduce(screensAfter, from)
/** The list was opened first, then the card. */
const onTheCard = run([visit(), arrived('list 1'), visit(CARD), arrived('card 1', CARD)])

describe('opening a screen', () => {
  it('a new one: a skeleton, one question, then the answer', () => {
    const waiting = run([visit(), arrived('list 1'), visit(CARD)])
    expect(waiting).toMatchObject({ node: null, ask: 1, inPlace: false })
    expect(run([arrived('card 1', CARD)], waiting)).toMatchObject({ node: 'card 1', ask: null })
  })
  it('one opened a moment ago: its copy at once, and the answer behind it', () => {
    const back = run([visit()], onTheCard)
    expect(back).toMatchObject({ node: 'list 1', from: 'kept', ask: 2 })
    expect(run([arrived('list 2')], back)).toMatchObject({ node: 'list 2', from: 'server', ask: null })
  })
  it('an old render seen again under the new address is not taken for the answer', () => {
    expect(run([visit(), arrived('card 1', LIST)], onTheCard)).toMatchObject({ node: 'list 1', ask: 2 })
  })
  it('another tab of the same screen: the head stays until it is here', () => {
    const tab = placeOf('/inquiries/a', 'tab=offer')
    expect(run([visit(tab)], onTheCard)).toMatchObject({ node: 'card 1', from: 'before', mount: onTheCard.mount })
  })
  it('the filters of a list are not another screen', () => {
    expect(placeOf('/inquiries', 'q=ann').key).toBe('/inquiries')
    expect(placeOf('/inquiries/a', 'tab=offer').key).not.toBe(CARD.key)
  })
})

describe('RED: what must not come back', () => {
  it('a copy from before a change of one\'s own', () => {
    expect(run([visit(LIST, V2)], onTheCard)).toMatchObject({ node: null, from: 'server', ask: 2 })
  })
  it('an answer asked for before the change: not shown, asked for again, and at most three times', () => {
    const waiting = run([visit(LIST, V2)], onTheCard)
    const late = run([arrived('old', LIST, { drawnAt: V1, version: V2 })], waiting)
    expect(late).toMatchObject({ node: null, ask: 3 })
    expect(run([arrived('new', LIST, { drawnAt: V2, version: V2 })], late)).toMatchObject({ node: 'new', ask: null })
    const never = run(['x', 'y'].map(id => arrived(id, LIST, { drawnAt: V1, version: V2 })), late)
    expect(never).toMatchObject({ node: 'y', ask: null })
    // Shown for want of a better one, but not kept as if it were current.
    expect(run([visit(CARD, V2), visit(LIST, V2)], never).node).toBeNull()
  })
  it('a copy on display when a save that was still on its way has ended', () => {
    expect(run([visit(), { type: 'outdated' }], onTheCard)).toMatchObject({ node: null, ask: 2 })
    expect(run([{ type: 'outdated' }], onTheCard)).toBe(onTheCard)
  })
  it('a copy that is too old', () => {
    expect(run([visit(LIST, V1, KEPT_MS)], onTheCard).node).toBeNull()
  })
  it('anything at all, once the server draws nothing for whoever is asking', () => {
    const out = run([{ type: 'forget' }], onTheCard)
    expect(out.node).toBeNull()
    expect(out.kept.size).toBe(0)
    expect(run([visit()], out).node).toBeNull()
  })
  it('more copies than the limit', () => {
    const many = run(Array.from({ length: KEPT_MAX + 5 }, (_, i) => [visit(placeOf(`/guides/${i}`, '')), arrived(`g${i}`, placeOf(`/guides/${i}`, ''))]).flat())
    expect(many.kept.size).toBe(KEPT_MAX)
    expect(many.kept.has('/guides/0')).toBe(false)
  })
})

describe('the answer behind a copy', () => {
  const back = run([visit()], onTheCard)
  it('untouched: starts anew from it', () => {
    expect(run([arrived('list 2')], back).mount).toBe(back.mount + 1)
  })
  it('a screen in use: new content, and what is typed stays', () => {
    expect(run([arrived('list 2', LIST, { touched: { any: true, edited: true } })], back)).toMatchObject({ node: 'list 2', mount: back.mount })
  })
  it('an editor with something typed keeps the version it was opened with, so a save cannot overwrite a newer one', () => {
    const editor = run([visit(EDITOR), arrived('post 1', EDITOR), visit(), arrived('list 2'), visit(EDITOR)], onTheCard)
    expect(run([arrived('post 2', EDITOR, { touched: { any: true, edited: true } })], editor)).toMatchObject({ node: 'post 1', mount: editor.mount, ask: null })
    // Only read or scrolled: the new one.
    expect(run([arrived('post 2', EDITOR, { touched: { any: true, edited: false } })], editor)).toMatchObject({ node: 'post 2', mount: editor.mount + 1 })
  })
})

describe('an answer that is not a screen', () => {
  it('"Not found" is shown where Next drew it, and the copy goes', () => {
    const gone = run([visit(), { type: 'answered', other: true }], onTheCard)
    expect(gone).toMatchObject({ other: true, ask: null })
    expect(gone.kept.has(LIST.key)).toBe(false)
  })
  it('nothing came: asked again, then it stays as it is', () => {
    const answered: ScreenEvent = { type: 'answered', other: false }
    expect(run([visit(), answered], onTheCard).ask).toBe(3)
    expect(run([visit(), answered, answered, answered], onTheCard)).toMatchObject({ node: 'list 1', ask: null })
  })
})
