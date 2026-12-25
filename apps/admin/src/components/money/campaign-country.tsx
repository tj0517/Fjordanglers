'use client'

import { useState } from 'react'
import { AD_COUNTRIES, type AdCountry } from '@fa/core/money/rules'
import { setCampaignCountry } from '@/actions/money'
import { ErrorText, INPUT } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** Which country a campaign is for; saved as soon as it is picked. */
export function CampaignCountry({ campaign, country }: { campaign: string; country: AdCountry | null }) {
  const { run, error, pending } = useSave()
  const [picked, setPicked] = useState<string>(country ?? '')
  return (
    <>
      <select
        aria-label={`Country of ${campaign}`} className={INPUT} disabled={pending} value={picked}
        onChange={e => {
          const value = e.target.value
          setPicked(value)
          run(() => setCampaignCountry({ campaign, country: value === '' ? null : value }), result => { if (!result.ok) setPicked(country ?? '') })
        }}
      >
        <option value="">Not assigned</option>
        {AD_COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      <ErrorText>{error}</ErrorText>
    </>
  )
}
