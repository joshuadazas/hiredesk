import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'

/** Validates Bearer token against CRON_SECRET (required, ≥32 chars). */
export function verifyCronBearer(authHeader: string | null): NextResponse | null {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 32) {
    console.error('CRON_SECRET is missing or shorter than 32 characters')
    return NextResponse.json({ error: 'Server misconfiguration' }, { status: 500 })
  }

  if (!authHeader?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const token = authHeader.slice('Bearer '.length)
  if (token.length !== secret.length) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const tokenBuf = Buffer.from(token)
  const secretBuf = Buffer.from(secret)
  if (!timingSafeEqual(tokenBuf, secretBuf)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return null
}