'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { confirmSignup } from '@fa/db/newsletter'
import { recordConsent } from '@/lib/newsletter/consent'

/** The button behind the link in the mail. The token is the caller's proof: only the mailbox has it. */
export async function confirmNewsletterSignup(token: string): Promise<void> {
  if (typeof token !== 'string') return
  const email = await confirmSignup(token)
  // After the answer: the person does not wait for Resend.
  if (email != null) after(() => recordConsent(email))
  revalidatePath('/newsletter/confirm/[token]', 'page')
}
