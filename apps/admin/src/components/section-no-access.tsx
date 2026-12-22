import { MessageScreen } from './ui/states'

/** A section this role does not have: the same box as every other empty or closed screen. */
export function SectionNoAccess() {
  return <MessageScreen crumbs={[['No access']]} title="No access" />
}
