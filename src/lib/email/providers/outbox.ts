import type { EmailProvider, EmailProviderResult, OutboundEmail } from './types'

/** Demo mode: never delivers; capture happens in the service layer. */
export const outboxProvider: EmailProvider = {
  async send(_msg: OutboundEmail): Promise<EmailProviderResult> {
    void _msg
    return { provider: 'outbox' }
  },
}