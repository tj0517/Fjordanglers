'use client'

import { useState } from 'react'
import { Button, ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'
import { AssignForm, type AssignProps } from './assign-form'

/** "Assign to…", or "Change" where somebody is assigned already. */
export function AssignControl({ label = 'Assign to…', ...props }: AssignProps & { label?: string }) {
  const [open, setOpen] = useState(false)
  const save = useSave()
  if (open) return <AssignForm {...props} save={save} onClose={() => setOpen(false)} />
  return <><Button onClick={() => setOpen(true)}>{label}</Button><ErrorText>{save.error}</ErrorText></>
}
