/** The local stand-in knows each invented screenshot (FA-A.37), also after the browser made a JPEG of it. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { readConversation } from '@fa/core/ai/read-conversation'
import { NOT_A_CHAT, SCREENS } from '@fa/db/testing/screens/screens'
import { fakeReadConversation } from './provider-fake-conversation'

const read = async (name: string) => {
  const png = readFileSync(join(__dirname, '../../../../packages/db/src/testing/screens', `${name}.png`))
  return readConversation([{ type: 'image/jpeg', bytes: await sharp(png).resize(700).jpeg({ quality: 60 }).toBuffer(), takenOn: '2026-12-23' }], fakeReadConversation)
}

it.each(Object.entries(SCREENS))('%s', async (name, screen) => {
  expect((await read(name)).messages.map(m => m.text)).toEqual(screen.messages.map(m => m.text))
})
it('RED: any other picture cannot be read', async () => {
  await expect(read(NOT_A_CHAT)).rejects.toThrow()
})
