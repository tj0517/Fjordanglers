/** What every action of the panel calls once it has, or may have, changed something. SERVER-ONLY. */
import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { DATA_VERSION_COOKIE } from './data-version'

/** The screen on display is drawn anew, and no screen the browser kept from before is shown again (FA-A.43). */
export async function dataChanged(path: string, type?: 'layout' | 'page'): Promise<void> {
  revalidatePath(path, type)
  await forgetKeptScreens()
}

/** In every tab of this browser. Also when the person signs in or out. */
export async function forgetKeptScreens(): Promise<void> {
  (await cookies()).set(DATA_VERSION_COOKIE, randomUUID(), { path: '/', sameSite: 'lax' })
}
