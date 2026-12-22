'use server'

import { revalidatePath } from 'next/cache'
import { confirmSignup } from '@fa/db/newsletter'

/** The button behind the link in the mail. The token is the caller's proof: only the mailbox has it. */
export async function confirmNewsletterSignup(token: string): Promise<void> {
  if (typeof token !== 'string') return
  await confirmSignup(token)
  revalidatePath('/newsletter/confirm/[token]', 'page')
}
