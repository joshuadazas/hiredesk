export interface OutboundEmail {
  to: string
  toName: string
  fromEmail: string
  fromName: string
  subject: string
  html: string
}

export interface EmailProviderResult {
  provider: string
  id?: string
}

export interface EmailProvider {
  send(message: OutboundEmail): Promise<EmailProviderResult>
}