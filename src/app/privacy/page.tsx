import Link from 'next/link'
import { brand } from '@/config/brand'

export const metadata = {
  title: `Privacy — ${brand.productName}`,
  description: 'Privacy and data handling for the HireDesk demonstration.',
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto max-w-2xl px-6 py-12">
        <p className="text-sm text-muted-foreground mb-2">
          <Link href="/" className="hover:text-foreground underline-offset-4 hover:underline">
            {brand.productName}
          </Link>
        </p>
        <h1 className="text-3xl font-semibold tracking-tight mb-2">Privacy notice</h1>
        <p className="text-muted-foreground mb-8">
          This site is a <strong>demonstration</strong> of the {brand.productName} hiring workflow.
          Please do not submit real personal data.
        </p>

        <div className="max-w-none space-y-6 text-sm leading-relaxed text-foreground">
          <WhatWeCollect />
          <WhoCanSee />
          <AiProcessing />
          <Retention />
        </div>
      </div>
    </div>
  )
}

function WhatWeCollect() {
  return (
    <section>
      <h2 className="text-lg font-semibold mb-2">What we store</h2>
      <p>
        When you complete a demo application form, we may store your name, email address, form
        answers, optional video recording, and metadata such as submission time. Consent text you
        accepted is stored with your submission.
      </p>
    </section>
  )
}

function WhoCanSee() {
  return (
    <section>
      <h2 className="text-lg font-semibold mb-2">Who can access it</h2>
      <p>
        Data is visible to the hiring manager who owns the job form and to demo administrators
        operating this instance. It is not sold or used for advertising.
      </p>
    </section>
  )
}

function AiProcessing() {
  return (
    <section>
      <h2 className="text-lg font-semibold mb-2">Automated processing</h2>
      <p>
        Some demo features send application content to Anthropic&apos;s API to generate form fields or
        rank candidates. Those providers process data according to their own terms; this demo is not
        a production HR system.
      </p>
    </section>
  )
}

function Retention() {
  return (
    <section>
      <h2 className="text-lg font-semibold mb-2">Retention and deletion</h2>
      <p>
        Demo data may be deleted at any time without notice. To request deletion of your submission,
        email{' '}
        <a href={`mailto:${brand.supportEmail}`} className="text-primary underline-offset-4 hover:underline">
          {brand.supportEmail}
        </a>
        .
      </p>
    </section>
  )
}