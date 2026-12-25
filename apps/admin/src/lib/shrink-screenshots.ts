/**
 * Screenshots before they leave the browser (FA-A.37): each is drawn again as a smaller JPEG, so that ten
 * of them fit into one request, and the day it was taken is read first, because the smaller one has no
 * such data. Browser only; nothing is kept.
 */
import { SCREENSHOT_MAX_EDGE, SCREENSHOTS_MAX_BYTES } from '@fa/db/shared/conversation-screens'
import { dayOf } from './inquiry-list'

export interface PreparedScreenshot {
  blob:    Blob
  /** 'YYYY-MM-DD' */
  takenOn: string
}

/** One picture alone may be this big; ten share the limit of the request. */
const MAX_BYTES = 900_000

const DAY = '(20\\d\\d)[-_.:]?(0[1-9]|1[0-2])[-_.:]?(0[1-9]|[12]\\d|3[01])'
const inName = new RegExp(`(?:^|\\D)${DAY}(?:\\D|$)`)
/** "2026:12:24 18:03:11", how a phone writes it inside a picture. */
const inside = /(20\d\d):(0[1-9]|1[0-2]):(0[1-9]|[12]\d|3[01]) \d\d:\d\d:\d\d/

/** From the name ("Screenshot_20261224-1803.png"), else from the picture, else when the file was saved. */
export function takenOnOf(name: string, head: string, lastModified: number, now: number): string {
  const today = dayOf(now)
  for (const found of [inName.exec(name), inside.exec(head)]) {
    const day = found == null ? null : `${found[1]}-${found[2]}-${found[3]}`
    if (day != null && day <= today) return day
  }
  const saved = dayOf(lastModified)
  return saved <= today ? saved : today
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => (blob == null ? reject(new Error('not drawn')) : resolve(blob)), 'image/jpeg', quality))

async function shrink(file: File, maxBytes: number): Promise<Blob> {
  const picture = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const paper = canvas.getContext('2d')
    if (paper == null) throw new Error('no canvas')
    let scale = Math.min(1, SCREENSHOT_MAX_EDGE / Math.max(picture.width, picture.height))
    for (;;) {
      canvas.width = Math.max(1, Math.round(picture.width * scale))
      canvas.height = Math.max(1, Math.round(picture.height * scale))
      // JPEG has no transparency: without this it would come out black.
      paper.fillStyle = '#fff'
      paper.fillRect(0, 0, canvas.width, canvas.height)
      paper.drawImage(picture, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.85, 0.7]) {
        const blob = await toJpeg(canvas, quality)
        if (blob.size <= maxBytes) return blob
      }
      scale *= 0.85
    }
  } finally {
    picture.close()
  }
}

/** Throws when one of the files is not a picture this browser can open. */
export async function prepareScreenshots(files: File[]): Promise<PreparedScreenshot[]> {
  const maxBytes = Math.min(MAX_BYTES, Math.floor(SCREENSHOTS_MAX_BYTES / files.length))
  const prepared: PreparedScreenshot[] = []
  // One after another: ten unpacked screenshots at once are a lot for a phone.
  for (const file of files) {
    const head = new TextDecoder('latin1').decode(await file.slice(0, 65_536).arrayBuffer())
    prepared.push({ takenOn: takenOnOf(file.name, head, file.lastModified, Date.now()), blob: await shrink(file, maxBytes) })
  }
  return prepared
}

export function screenshotsForm(screenshots: PreparedScreenshot[]): FormData {
  const form = new FormData()
  for (const { blob, takenOn } of screenshots) {
    // A neutral name: the original one can hold a client's name.
    form.append('screenshot', blob, 'screenshot.jpg')
    form.append('takenOn', takenOn)
  }
  return form
}
