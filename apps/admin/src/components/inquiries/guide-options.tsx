import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { rankText } from '@/lib/location-text'

const GROUPS = [['place', 'Guides for this place'], ['country', 'Guides for this country'], ['other', 'Other guides']] as const

/** The guides of a select, the ones for this trip on top: the same list for "Ask guide" (FA-A.27) and "Choose guide" (FA-A.34). */
export function GuideOptions({ guides }: { guides: GuideRequestChoices['guides'] }) {
  const groups = GROUPS.map(([key, label]) => ({ key, label, guides: guides.filter(g => g.group === key) })).filter(g => g.guides.length > 0)
  return (
    <>
      <option value="">Choose a guide</option>
      {groups.map(group => (
        <optgroup key={group.key} label={groups.length === 1 && group.key === 'other' ? 'Guides' : group.label}>
          {group.guides.map(g => (
            <option key={g.id} value={g.id}>{g.at == null ? g.name : `${g.name} — ${g.at.location}, ${rankText(g.at.rank)}`}</option>
          ))}
        </optgroup>
      ))}
    </>
  )
}
