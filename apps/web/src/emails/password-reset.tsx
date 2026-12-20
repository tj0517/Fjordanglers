import { CardSection, EmailLayout, MainButton, Para, Title } from './_shared'
import { CLIENT_TEXT_FOOTER } from './client-mail'

export interface PasswordResetEmailProps {
  resetUrl: string
  assetBase?: string
}

export const PASSWORD_RESET_SUBJECT = 'Reset your FjordAnglers password'

const INTRO = 'We received a request to reset the password for your FjordAnglers account. Click the button below to choose a new password.'
const NOTE_AFTER = "If you didn't request a password reset, you can safely ignore this email — your password will remain unchanged."

export function PasswordResetEmail({ resetUrl, assetBase }: PasswordResetEmailProps) {
  return (
    <EmailLayout preview="Reset your FjordAnglers password — link valid for 1 hour." assetBase={assetBase}>
      <CardSection>
        <Title>Reset your password</Title>
        <Para>{INTRO}</Para>
        <div style={{ margin: '6px 0 24px' }}>
          <MainButton href={resetUrl}>Reset Password</MainButton>
        </div>
        <Para last>
          This link expires in <strong>1 hour</strong>. {NOTE_AFTER}
        </Para>
      </CardSection>
    </EmailLayout>
  )
}

export function passwordResetText({ resetUrl }: PasswordResetEmailProps): string {
  return [
    'Reset your password',
    INTRO,
    `Reset Password:\n${resetUrl}`,
    `This link expires in 1 hour. ${NOTE_AFTER}`,
    CLIENT_TEXT_FOOTER,
  ].join('\n\n')
}
