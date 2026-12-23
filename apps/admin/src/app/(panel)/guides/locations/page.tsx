import { listLocations } from '@fa/db/locations/read'
import { GuidesTabs } from '@/components/guides/guides-tabs'
import { LocationList } from '@/components/locations/location-list'
import { NewLocation } from '@/components/locations/new-location'
import { PageBody, PageHeader } from '@/components/ui/page'
import { staffPage } from '@/lib/panel-page'

export default staffPage(async () => {
  const countries = await listLocations()
  return (
    <>
      <PageHeader
        crumbs={[['Guides', '/guides'], ['Locations']]} label="FjordAnglers Admin" title="Locations"
        actions={<NewLocation countries={countries.map(({ id, name }) => ({ id, name }))} />}
        tabs={<GuidesTabs active="locations" />}
      />
      <PageBody>
        <LocationList countries={countries} />
      </PageBody>
    </>
  )
})
