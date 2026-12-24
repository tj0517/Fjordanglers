'use client'

import type { CardMessage } from '@fa/core/inquiries/card'
import { fileSizeText } from '@fa/db/shared/message-attachments'
import { openMessageFile } from '@/actions/reply'
import { ErrorText } from '@/components/ui/controls'
import { useOpenFile } from '@/lib/use-open-file'
import { FileName } from './file-name'

/** The files that went out with a message; a click opens exactly what the client got. */
export function MessageFiles({ inquiryId, messageId, files }: { inquiryId: string; messageId: string; files: CardMessage['files'] }) {
  const file = useOpenFile()
  return (
    <>
      <ul aria-label="Files" className="flex flex-col gap-1">
        {files.map(({ path, name, size }) => (
          <li key={path}>
            <FileName name={name} onOpen={() => void file.open(name, () => openMessageFile({ inquiryId, messageId, path }))} />
            <span className="text-muted"> · {fileSizeText(size)}</span>
          </li>
        ))}
      </ul>
      <ErrorText>{file.error}</ErrorText>
    </>
  )
}
