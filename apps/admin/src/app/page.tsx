import { redirect } from 'next/navigation'
import { HOME_PATH } from '@/lib/sections'

export default function RootPage() {
  redirect(HOME_PATH)
}
