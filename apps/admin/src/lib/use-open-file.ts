'use client'

import { useState } from 'react'
import { opensInBrowser } from '@fa/db/shared/message-attachments'

export type OpenFileResult = { ok: true; url: string } | { ok: false; message: string }

/**
 * Opens a private file through a short-lived link the server issues on the click. PDF and images open in
 * a new tab, taken before the server answers so that the browser does not see a pop-up; Word and Excel
 * files download, and the page stays.
 */
export function useOpenFile() {
  const [error, setError] = useState<string | null>(null)
  async function open(name: string, link: () => Promise<OpenFileResult>) {
    setError(null)
    const tab = opensInBrowser(name) ? window.open('', '_blank') : null
    const result = await link().catch((): OpenFileResult => ({ ok: false, message: 'This file could not be opened. Please try again.' }))
    if (!result.ok) {
      tab?.close()
      return setError(result.message)
    }
    if (tab == null) window.location.assign(result.url)
    else tab.location.href = result.url
  }
  return { open, error }
}
