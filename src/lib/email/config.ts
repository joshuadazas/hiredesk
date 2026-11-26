export type EmailMode = 'outbox' | 'sendgrid'

export function getEmailMode(): EmailMode {
  const raw = process.env.EMAIL_MODE?.toLowerCase()
  if (raw === 'sendgrid') return 'sendgrid'
  return 'outbox'
}

export function getEmailFrom(): string | null {
  const from = process.env.EMAIL_FROM || process.env.SENDGRID_FROM_EMAIL
  return from?.trim() || null
}

export function getVideoRequestDelayMinutes(): number {
  const raw = process.env.VIDEO_REQUEST_DELAY_MINUTES
  if (raw === undefined || raw === '') return 0
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 0 ? n : 0
}