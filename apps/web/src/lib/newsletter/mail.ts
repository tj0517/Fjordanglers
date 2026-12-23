/** Turns a draft into the mail that goes out: HTML, plain text and the hash a test is remembered by (FA-7.22). SERVER-ONLY. */
import { createElement } from 'react'
import { render } from '@react-email/components'
import { imageUrl } from '@fa/db/newsletter-images'
import { getNewsletterFooter, newsletterHash, type Newsletter } from '@fa/db/newsletters'
import { campaignOf, type NewsletterDraft } from '@fa/db/shared/newsletter/content'
import { NewsletterEmail, newsletterText } from '@/emails/newsletter'
import { graphicOf } from './graphic'

export type BuiltMail = { subject: string; html: string; text: string; hash: string }

export async function buildNewsletter(createdAt: string, draft: NewsletterDraft): Promise<BuiltMail> {
  const { hero: chosen } = draft.content
  const [footer, graphic] = await Promise.all([getNewsletterFooter(), chosen.mode === 'photo' ? graphicOf(chosen) : null])
  const hero = chosen.mode === 'own' && chosen.own != null
    ? { src: imageUrl(chosen.own.path), alt: chosen.ownAlt }
    : graphic != null ? { src: imageUrl(graphic.path), alt: graphic.alt } : null
  const props = { draft, footer, campaign: campaignOf(createdAt, draft.subject), hero, imageUrl }
  const html = await render(createElement(NewsletterEmail, props))
  const text = newsletterText(props)
  return { subject: draft.subject, html, text, hash: newsletterHash({ subject: draft.subject, inboxText: draft.inboxText, html, text }) }
}

/** The stored draft in the shape the mail is made from; null when its content cannot be read. */
export const draftOf = (row: Newsletter): NewsletterDraft | null =>
  row.content == null ? null : { subject: row.subject, inboxText: row.inboxText, signature: row.signature, content: row.content }
