import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export function hashClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'unknown'
  return createHash('sha256').update(ip).digest('hex')
}

export async function rateLimit(opts: {
  key: string
  limit: number
  windowSeconds: number
}): Promise<{ ok: boolean; retryAfter: number }> {
  const adminClient = createAdminClient()
  const { data, error } = await adminClient.rpc('check_rate_limit', {
    p_key: opts.key,
    p_limit: opts.limit,
    p_window_seconds: opts.windowSeconds,
  })

  if (error) {
    console.error('Rate limit RPC failed:', error)
    return { ok: false, retryAfter: opts.windowSeconds }
  }

  const allowed = data === true
  return { ok: allowed, retryAfter: allowed ? 0 : opts.windowSeconds }
}

export function rateLimitResponse(retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: 'Too many requests' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  )
}

export function aiDailyKey(): string {
  const day = new Date().toISOString().slice(0, 10)
  return `ai:global:${day}`
}