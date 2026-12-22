'use client'

import { useState } from 'react'
import { Button, ErrorText, type ButtonTone } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'
import { AssignForm, type AssignProps } from './assign-form'

/** "Assign to…", or "Change" where somebody is assigned already. */
export function AssignControl({ label = 'Assign to…', tone, ...props }: AssignProps & { label?: string; tone?: ButtonTone }) {
  const [open, setOpen] = useState(false)
  const save = useSave()
  if (open) return <AssignForm {...props} save={save} onClose={() => setOpen(false)} />
  return <><Button tone={tone} onClick={() => setOpen(true)}>{label}</Button><ErrorText>{save.error}</ErrorText></>
}
