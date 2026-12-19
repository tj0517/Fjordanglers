import { createServiceClient } from '@fa/db/server'
import { PipelineClient } from './PipelineClient'
import { requireAdminPage } from '@/lib/auth/admin-page'

export const metadata = { title: 'Pipeline — FjordAnglers Admin' }

export default async function PipelinePage() {
  await requireAdminPage()

  const supabase = createServiceClient()

  const [{ data: rawInquiries }, { data: rawAdDays }, { data: rawSettings }] = await Promise.all([
    supabase.from('inquiries')
      .select('id, created_at, status, stage_reached, offer_sent_at, deposit_paid_at, offer_deposit_eur, deposit_amount, internal_commission_eur, offer_total_eur, deal_currency, deposit_amount_cents, deposit_currency, deposit_eur_rate')
      .order('created_at', { ascending: true }),
    supabase.from('ad_campaigns')
      .select('date, clicks, spend')
      .order('date', { ascending: true }),
    supabase.from('finance_settings')
      .select('key, value'),
  ])

  const settings   = (rawSettings ?? []) as { key: string; value: string }[]
  const eurRate    = parseFloat(settings.find(s => s.key === 'eur_pln_rate')?.value  ?? '4.25')
  const usdEurRate = parseFloat(settings.find(s => s.key === 'usd_eur_rate')?.value  ?? '0.92')

  return (
    <PipelineClient
      inquiries={rawInquiries ?? []}
      adDays={rawAdDays ?? []}
      eurRate={eurRate}
      usdEurRate={usdEurRate}
    />
  )
}
