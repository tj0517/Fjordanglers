/**
 * Where the globe writes the names of our destinations (FA-A.46): each at its place, and one that would
 * lie on another moves up or down, no further than it has to. Pure, so it can be tested without a canvas.
 */

/** Centre and size of a name, in the canvas's CSS pixels; the size is also what can be clicked. */
export type Label = { slug: string; x: number; y: number; w: number; h: number }

const across = (a: Label, b: Label) => Math.abs(a.x - b.x) < (a.w + b.w) / 2
const clash = (a: Label, b: Label) => across(a, b) && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1e-6

/** `labels` in order of importance: the first stays where it is. No two of the result overlap. */
export function placeLabels(labels: readonly Label[]): Label[] {
  const placed: Label[] = []
  for (const label of labels) {
    // Its own place, else touching the top or the bottom edge of a name already there.
    const free = [label.y, ...placed.flatMap(p => [p.y - (p.h + label.h) / 2, p.y + (p.h + label.h) / 2])]
      .map(y => ({ ...label, y }))
      .filter(l => !placed.some(p => clash(l, p)))
      .sort((a, b) => Math.abs(a.y - label.y) - Math.abs(b.y - label.y))
    placed.push(free[0] ?? label)
  }
  return placed
}
