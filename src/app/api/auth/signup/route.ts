import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { LIMITS } from '@/config/limits'
import { hashClientIp, rateLimit, rateLimitResponse } from '@/lib/rate-limit'

export async function POST(request: NextRequest) {
  try {
    const ipKey = hashClientIp(request)
    const rl = await rateLimit({
      key: `signup:ip:${ipKey}`,
      limit: LIMITS.SIGNUP_PER_IP_HOUR,
      windowSeconds: LIMITS.RATE_LIMIT_WINDOW_SECONDS,
    })
    if (!rl.ok) {
      return rateLimitResponse(rl.retryAfter)
    }

    const { email, password, fullName } = await request.json()

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      )
    }

    if (password.length < LIMITS.PASSWORD_MIN) {
      return NextResponse.json(
        { error: `Password must be at least ${LIMITS.PASSWORD_MIN} characters` },
        { status: 400 }
      )
    }

    const cookieStore = await cookies()

    const response = NextResponse.json({ success: true })

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options)
            })
          },
        },
      }
    )

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName || '',
        },
      },
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(
      {
        success: true,
        user: data.user,
        session: data.session,
        message: 'Account created successfully',
      },
      {
        headers: response.headers,
      }
    )
  } catch (error) {
    console.error('Signup error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}