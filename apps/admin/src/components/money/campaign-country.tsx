'use client'

import { AD_COUNTRIES, type AdCountry } from '@fa/core/money/rules'
import { setCampaignCountry } from '@/actions/money'
import { ErrorText, INPUT } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** Which country a campaign is for; saved as soon as it is picked. */
export function CampaignCountry({ campaign, country }: { campaign: string; country: AdCountry | null }) {
  const { run, error, pending } = useSave()
  return (
    <>
      <select
        aria-label={`Country of ${campaign}`} className={INPUT} disabled={pending} value={country ?? ''}
        onChange={e => { const picked = e.target.value; run(() => setCampaignCountry({ campaign, country: picked === '' ? null : picked }), () => {}) }}
      >
        <option value="">Not assigned</option>
        {AD_COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      <ErrorText>{error}</ErrorText>
    </>
  )
}
