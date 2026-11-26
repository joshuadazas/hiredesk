import Link from 'next/link'
import { privacyDisclosure, privacyPolicyHref } from '@/config/brand'

/** Renders consent copy that matches privacyDisclosure() word for word (Privacy Policy is the only link). */
export function PrivacyConsentText({ className }: { className?: string }) {
  const text = privacyDisclosure()
  const linkPhrase = 'See the Privacy Policy.'
  const prefix = text.endsWith(linkPhrase) ? text.slice(0, -linkPhrase.length) : text

  const policyHref = privacyPolicyHref()
  const isInternal = policyHref.startsWith('/')

  return (
    <p className={className}>
      {prefix}
      See the{' '}
      {isInternal ? (
        <Link href={policyHref} className="text-primary underline-offset-4 hover:underline">
          Privacy Policy
        </Link>
      ) : (
        <a href={policyHref} className="text-primary underline-offset-4 hover:underline" target="_blank" rel="noopener noreferrer">
          Privacy Policy
        </a>
      )}
      .
    </p>
  )
}