import type { ReactNode } from 'react'
import { FileText, Mail, MessageSquare, Smartphone } from 'lucide-react'
import type { InquiryListMessage } from '@fa/core/inquiries/list'

/** Who wrote a message and through what, the same on the list and on the card. */
export const AUTHORS: Record<InquiryListMessage['from'], string> = { client: 'Client', us: 'You', 'us-to-guide': 'You to guide', guide: 'Guide' }

export const FORM_LABEL = 'Inquiry form'
const CHANNELS: Record<InquiryListMessage['channel'], { label: string; icon: ReactNode }> = {
  email:     { label: 'Email',     icon: <Mail size={13} /> },
  whatsapp:  { label: 'WhatsApp',  icon: <MessageSquare size={13} /> },
  instagram: { label: 'Instagram', icon: <span className="text-[11px] leading-none font-bold">IG</span> },
  sms:       { label: 'SMS',       icon: <Smartphone size={13} /> },
  form:      { label: FORM_LABEL,  icon: <FileText size={13} /> },
}

export function ChannelIcon({ channel }: { channel: InquiryListMessage['channel'] }) {
  const { label, icon } = CHANNELS[channel]
  return <span role="img" aria-label={label} title={label} className="flex h-5 flex-shrink-0 items-center text-foreground/45">{icon}</span>
}
