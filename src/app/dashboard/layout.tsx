import DashboardLayoutClient from './DashboardLayoutClient'
import { getEmailMode } from '@/lib/email/config'

// Force dynamic rendering - prevents caching of auth state
export const dynamic = 'force-dynamic'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const emailMode = getEmailMode()
  return <DashboardLayoutClient emailMode={emailMode}>{children}</DashboardLayoutClient>
}
