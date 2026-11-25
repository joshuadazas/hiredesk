import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // Only run Supabase auth checks on routes that need it
  // This significantly reduces latency for public routes
  const authRequiredPaths = ['/dashboard', '/signin', '/signup']
  const needsAuthCheck = authRequiredPaths.some(path => 
    pathname === path || pathname.startsWith(`${path}/`)
  )

  if (!needsAuthCheck) {
    return NextResponse.next()
  }

  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Only match routes that need auth:
     * - /dashboard (and sub-routes)
     * - /signin
     * - /signup
     */
    '/dashboard/:path*',
    '/signin',
    '/signup',
  ],
}
