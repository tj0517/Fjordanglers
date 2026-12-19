import { PanelCms } from '@/components/pages/panel-cms'
import { panelLinks } from '@/lib/cms/panel-links'

export default function PagesLayout({ children }: { children: React.ReactNode }) {
  return <PanelCms links={panelLinks()}>{children}</PanelCms>
}
