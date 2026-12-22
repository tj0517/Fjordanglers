import type { SeasonPageTexts } from '@fa/db/shared/season-page/texts'
import { CardSection, EmailLayout, MainButton, Para, Title } from './_shared'
import { CLIENT_TEXT_FOOTER } from './client-mail'

export interface NewsletterConfirmEmailProps {
  /** The mail's words are edited with the page they belong to (panel → "2027 page"). */
  texts: Pick<SeasonPageTexts, 'mailSubject' | 'mailHeading' | 'mailText' | 'mailButton' | 'mailNote'>
  confirmUrl: string
}

export function NewsletterConfirmEmail({ texts, confirmUrl }: NewsletterConfirmEmailProps) {
  return (
    <EmailLayout preview={texts.mailText}>
      <CardSection>
        <Title>{texts.mailHeading}</Title>
        {texts.mailText.split(/\n\s*\n/).map(paragraph => <Para key={paragraph}>{paragraph}</Para>)}
        <div style={{ margin: '6px 0 24px' }}>
          <MainButton href={confirmUrl}>{texts.mailButton}</MainButton>
        </div>
        <Para last>{texts.mailNote}</Para>
      </CardSection>
    </EmailLayout>
  )
}

export function newsletterConfirmText({ texts, confirmUrl }: NewsletterConfirmEmailProps): string {
  return [texts.mailHeading, texts.mailText, `${texts.mailButton}:\n${confirmUrl}`, texts.mailNote, CLIENT_TEXT_FOOTER].join('\n\n')
}
