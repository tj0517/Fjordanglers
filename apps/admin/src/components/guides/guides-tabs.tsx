import { Tabs } from '@/components/ui/tabs'

/** Guides and the places they guide in, side by side (FA-A.17). */
export function GuidesTabs({ active }: { active: 'guides' | 'locations' }) {
  return (
    <Tabs
      path="/guides" active={active}
      items={[{ key: 'guides', label: 'Guides', href: '/guides' }, { key: 'locations', label: 'Locations', href: '/guides/locations' }]}
    />
  )
}
