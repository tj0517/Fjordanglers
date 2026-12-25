import type { ReactNode } from 'react'
import { FileText, Mail, MessageSquare, Pencil, Smartphone } from 'lucide-react'
import type { InquiryListMessage } from '@fa/core/inquiries/list'

/** Who wrote a message and through what, the same on the list and on the card. */
export const AUTHORS: Record<InquiryListMessage['from'], string> = { client: 'Client', us: 'You', 'us-to-guide': 'You to guide', guide: 'Guide' }

const CHANNELS: Record<InquiryListMessage['channel'], { label: string; icon: ReactNode }> = {
  email:     { label: 'Email',     icon: <Mail size={13} /> },
  whatsapp:  { label: 'WhatsApp',  icon: <MessageSquare size={13} /> },
  instagram: { label: 'Instagram', icon: <span className="text-[11px] leading-none font-bold">IG</span> },
  sms:       { label: 'SMS',       icon: <Smartphone size={13} /> },
  form:      { label: 'Inquiry form',  icon: <FileText size={13} /> },
  typed:     { label: 'First message', icon: <Pencil size={13} /> },
}

/** Over a message of the conversation; the text of the inquiry itself says how it reached us. */
export function signatureOf({ channel, from, guideName }: Pick<InquiryListMessage, 'channel' | 'from'> & { guideName: string | null }): string {
  if (channel === 'form' || channel === 'typed') return CHANNELS[channel].label
  if (from !== 'us-to-guide') return AUTHORS[from]
  const [firstName] = guideName?.trim().split(/\s+/) ?? []
  return firstName ? `To guide: ${firstName}` : 'To guide'
}

export function ChannelIcon({ channel }: { channel: InquiryListMessage['channel'] }) {
  const { label, icon } = CHANNELS[channel]
  return <span role="img" aria-label={label} title={label} className="flex h-5 flex-shrink-0 items-center text-muted">{icon}</span>
}
