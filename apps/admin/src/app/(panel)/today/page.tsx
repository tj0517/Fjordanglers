import { readToday } from '@fa/core/offers/offer-requests'
import { createServiceClient } from '@fa/db/server'
import { ownerCaller } from '@/lib/auth'
import { TodayScreen } from '@/components/today/today-screen'
import { PageBody, PageHeader } from '@/components/ui/page'
import { ErrorBox } from '@/components/ui/states'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async (_props: unknown, { userId }) => {
  const [today, owner] = await Promise.all([
    readToday(createServiceClient(), userId).catch((error: unknown) => {
      console.error('[today] could not be read:', error instanceof Error ? error.message : 'unknown error')
      return null
    }),
    ownerCaller(),
  ])
  if (today == null) {
    return (
      <>
        <PageHeader crumbs={[['Today']]} label="FjordAnglers Admin" title="Today" />
        <PageBody><ErrorBox>Your list could not be loaded. Please reload the page.</ErrorBox></PageBody>
      </>
    )
  }
  return <TodayScreen today={today} sends={owner != null} now={Date.now()} />
})
