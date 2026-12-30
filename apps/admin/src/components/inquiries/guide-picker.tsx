'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { fold } from '@fa/db/shared/fold'
import { INPUT } from '@/components/ui/controls'
import { guideGroups, guideText } from './guide-options'

interface Props {
  label:    string
  guides:   GuideRequestChoices['guides']
  value:    string
  disabled: boolean
  onPick:   (guideId: string) => void
}

/**
 * The guides in a dropdown with a search by name (FA-A.46), in the groups and the order of `GuideOptions`.
 * A combobox by the ARIA pattern: arrows move, Enter picks, Escape closes.
 */
export function GuidePicker({ label, guides, value, disabled, onPick }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)

  const chosen = guides.find(g => g.id === value)
  const q = fold(query)
  const groups = guideGroups(guides).map(g => ({ ...g, guides: g.guides.filter(guide => fold(guide.name).includes(q)) })).filter(g => g.guides.length > 0)
  const shown = groups.flatMap(g => g.guides)
  const optionId = (guideId: string) => `${id}-${guideId}`

  useEffect(() => {
    if (open && active != null) list.current?.querySelector(`[data-guide="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function show() {
    if (open || disabled) return
    setQuery(''); setActive(value === '' ? null : value); setOpen(true)
  }
  function pick(guideId: string) {
    onPick(guideId); setOpen(false)
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      if (shown.length === 0) return
      const at = shown.findIndex(g => g.id === active)
      const next = e.key === 'ArrowDown' ? at + 1 : at < 0 ? shown.length - 1 : at - 1
      setActive(shown[(next + shown.length) % shown.length].id)
    } else if (e.key === 'Enter') {
      // Never sends the form: that is the Send button's.
      e.preventDefault()
      if (!open) show()
      else if (active != null && shown.some(g => g.id === active)) pick(active)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && active != null ? optionId(active) : undefined}
        autoComplete="off" className={`${INPUT} pr-9`} disabled={disabled}
        placeholder={open && chosen != null ? guideText(chosen) : open ? 'Search by name' : 'Choose a guide'}
        value={open ? query : chosen == null ? '' : guideText(chosen)}
        onClick={show} onBlur={() => setOpen(false)} onKeyDown={onKeyDown}
        onChange={e => {
          const typed = e.target.value
          // Typing over a closed box starts a search with the new letters, not with the chosen name.
          const next = open || chosen == null ? typed : typed.replace(guideText(chosen), '')
          setQuery(next); setOpen(true)
          setActive(guideGroups(guides).flatMap(g => g.guides).find(g => fold(g.name).includes(fold(next)))?.id ?? null)
        }}
      />
      <ChevronDown aria-hidden size={16} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
      {open && (
        // Without the default of a press the box keeps the focus, so a click on a guide is not lost to its blur.
        <div ref={list} id={`${id}-list`} role="listbox" aria-label={label} onMouseDown={e => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-card border border-control bg-surface py-1 shadow-pop">
          {groups.map(group => (
            <div key={group.key} role="group" aria-labelledby={`${id}-${group.key}`}>
              <p id={`${id}-${group.key}`} className="px-3 pt-2 pb-1 text-[12px] font-medium text-muted">{group.label}</p>
              {group.guides.map(g => (
                <div key={g.id} id={optionId(g.id)} data-guide={g.id} role="option" aria-selected={g.id === value}
                  className={`cursor-pointer break-words px-3 py-2 lg:py-1.5 ${g.id === active ? 'bg-selected' : ''} ${g.id === value ? 'font-semibold' : ''}`}
                  onMouseMove={() => setActive(g.id)} onClick={() => pick(g.id)}>
                  {guideText(g)}
                </div>
              ))}
            </div>
          ))}
          {shown.length === 0 && <p className="px-3 py-2 text-muted">No guide with this name.</p>}
        </div>
      )}
    </div>
  )
}
