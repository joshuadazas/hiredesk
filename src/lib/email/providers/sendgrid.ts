import sgMail from '@sendgrid/mail'
import type { EmailProvider, EmailProviderResult, OutboundEmail } from './types'

const SANDBOX = process.env.SENDGRID_SANDBOX_MODE === 'true'

function initSendGrid(): void {
  const apiKey = process.env.SENDGRID_API_KEY
  if (!apiKey) {
    throw new Error('SENDGRID_API_KEY environment variable is not set')
  }
  sgMail.setApiKey(apiKey)
}

export const sendgridProvider: EmailProvider = {
  async send(message: OutboundEmail): Promise<EmailProviderResult> {
    initSendGrid()

    const [response] = await sgMail.send({
      to: message.to,
      from: { email: message.fromEmail, name: message.fromName },
      subject: message.subject,
      html: message.html,
      mailSettings: SANDBOX ? { sandboxMode: { enable: true } } : undefined,
    })

    const id = response?.headers?.['x-message-id'] as string | undefined
    return { provider: 'sendgrid', id }
  },
}