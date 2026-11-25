import DashboardLayoutClient from './DashboardLayoutClient'

// Force dynamic rendering - prevents caching of auth state
export const dynamic = 'force-dynamic'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <DashboardLayoutClient>{children}</DashboardLayoutClient>
}
