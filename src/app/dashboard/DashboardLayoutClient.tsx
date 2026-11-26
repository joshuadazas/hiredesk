'use client'

import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { LogOut, User, Shield, Briefcase, Loader2, AlertTriangle, Eye, BarChart3, Inbox } from 'lucide-react'
import type { EmailMode } from '@/lib/email/config'

export default function DashboardLayoutClient({
  children,
  emailMode = 'outbox',
}: {
  children: React.ReactNode
  emailMode?: EmailMode
}) {
  const { user, profile, isLoading, signOut } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/signin')
    }
  }, [isLoading, user, router])

  const handleSignOut = async () => {
    await signOut()
    window.location.href = '/'
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-full bg-red-50 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900">Profile Not Found</h2>
          <p className="text-sm text-gray-500">
            Your user profile could not be loaded. This usually means the database migration hasn&apos;t been run.
          </p>
          <p className="text-xs text-gray-400">
            Please contact your administrator or run the auth migration SQL.
          </p>
          <Button variant="outline" onClick={handleSignOut}>
            Sign out
          </Button>
        </div>
      </div>
    )
  }

  const isAdmin = profile.role === 'people_ops_admin'

  return (
    <div className="min-h-screen bg-[#F3F4F6]">
      {/* Navbar */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="text-xl font-bold tracking-tight text-gray-900">HireDesk</span>
            </Link>

            {/* Right side */}
            <div className="flex items-center gap-4">
              {/* Viewing scope */}
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-xs font-medium text-gray-500">
                <Eye className="w-3.5 h-3.5" />
                <span>{isAdmin ? 'Viewing: All items' : 'Viewing: My items'}</span>
              </div>

              {/* Role badge */}
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 border border-gray-200 text-xs font-medium text-gray-700">
                {isAdmin ? (
                  <Shield className="w-3.5 h-3.5" />
                ) : (
                  <Briefcase className="w-3.5 h-3.5 text-gray-500" />
                )}
                <span>{isAdmin ? 'People Ops Admin' : 'Hiring Manager'}</span>
              </div>

              <Link
                href="/dashboard/analytics"
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-600 text-xs font-medium hover:bg-indigo-100 transition-colors"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Analytics</span>
              </Link>

              <Link
                href="/dashboard/outbox"
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-600 text-xs font-medium hover:bg-indigo-100 transition-colors"
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>Outbox</span>
              </Link>

              {/* Divider */}
              <div className="h-8 w-px bg-gray-200 mx-1 hidden sm:block" />

              {/* User info + actions */}
              <div className="flex items-center gap-3">
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-medium text-gray-900 leading-none">
                    {profile.full_name || user.email?.split('@')[0]}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">{user.email}</p>
                </div>
                <div className="h-9 w-9 rounded-full bg-slate-200 flex items-center justify-center text-gray-500">
                  <User className="w-5 h-5" />
                </div>
                <button
                  onClick={handleSignOut}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                  title="Sign out"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>

      {emailMode === 'outbox' && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-center text-xs sm:text-sm py-2 px-4">
          Demo mode: candidate emails are not delivered; see{' '}
          <Link href="/dashboard/outbox" className="font-semibold underline underline-offset-2">
            Outbox
          </Link>
          .
        </div>
      )}

      {/* Main content */}
      <main>{children}</main>
    </div>
  )
}
