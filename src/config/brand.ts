const appUrl =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_APP_URL
    ? process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')
    : ''

function resolvePrivacyUrl(privacyUrl: string): string {
  if (privacyUrl.startsWith('http://') || privacyUrl.startsWith('https://')) {
    return privacyUrl
  }
  if (appUrl) {
    return `${appUrl}${privacyUrl.startsWith('/') ? privacyUrl : `/${privacyUrl}`}`
  }
  return privacyUrl.startsWith('/') ? privacyUrl : `/${privacyUrl}`
}

/** Primary accent for inline HTML (e.g. email buttons); matches CSS `--brand`. */
export const brandAccentColor = '#312e81'

export const brand = {
  productName: 'HireDesk',
  companyName: process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'HireDesk Demo',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@example.com',
  privacyUrl: process.env.NEXT_PUBLIC_PRIVACY_URL ?? '/privacy',
} as const

/** Plain-text consent stored on submit; must match visible copy word for word. */
export function privacyDisclosure(): string {
  return (
    'This is a demonstration application. Please do not submit real personal data. ' +
    `By checking this box I allow ${brand.companyName} to store and process the information I enter solely to demonstrate the hiring workflow. ` +
    `I understand I can ask for my data to be deleted by writing to ${brand.supportEmail}. ` +
    'See the Privacy Policy.'
  )
}

export function privacyPolicyHref(): string {
  return resolvePrivacyUrl(brand.privacyUrl)
}

export function hiringTeamSignature(): string {
  return `The ${brand.companyName} Hiring Team`
}