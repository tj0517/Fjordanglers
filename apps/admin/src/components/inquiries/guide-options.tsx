import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { rankText } from '@/lib/location-text'

type Guides = GuideRequestChoices['guides']

const GROUPS = [['place', 'Guides for this place'], ['country', 'Guides for this country'], ['other', 'Other guides']] as const

/** The guides for this trip on top: the same groups and order for "Ask guide" (FA-A.27) and "Choose guide" (FA-A.34). */
export function guideGroups(guides: Guides) {
  const groups = GROUPS.map(([key, label]) => ({ key, label: label as string, guides: guides.filter(g => g.group === key) })).filter(g => g.guides.length > 0)
  return groups.length === 1 && groups[0].key === 'other' ? [{ ...groups[0], label: 'Guides' }] : groups
}

export const guideText = (g: Guides[number]) => (g.at == null ? g.name : `${g.name} — ${g.at.location}, ${rankText(g.at.rank)}`)

export function GuideOptions({ guides }: { guides: Guides }) {
  return (
    <>
      <option value="">Choose a guide</option>
      {guideGroups(guides).map(group => (
        <optgroup key={group.key} label={group.label}>
          {group.guides.map(g => <option key={g.id} value={g.id}>{guideText(g)}</option>)}
        </optgroup>
      ))}
    </>
  )
}
