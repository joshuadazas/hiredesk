import { brand } from '@/config/brand'
import { createAdminClient } from '@/lib/supabase/server'
import { getEmailFrom, getEmailMode } from '@/lib/email/config'
import { outboxProvider } from '@/lib/email/providers/outbox'
import { sendgridProvider } from '@/lib/email/providers/sendgrid'
import type { EmailProvider } from '@/lib/email/providers/types'
import {
  renderChroInterviewEmail,
  renderInterviewSchedulingEmail,
  renderRejectionEmail,
  renderVideoRequestEmail,
  type EmailTemplateId,
  type RenderedEmail,
} from '@/lib/email/templates'

async function resolveApplicationOwner(applicationId: string): Promise<string | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('applications')
    .select(`
      form_schemas!inner (
        job_requisitions!inner ( user_id )
      )
    `)
    .eq('id', applicationId)
    .single()

  if (error || !data) {
    console.error(`Could not resolve owner for application ${applicationId}:`, error)
    return null
  }

  const nested = data.form_schemas as unknown as {
    job_requisitions: { user_id: string }
  }
  return nested.job_requisitions?.user_id ?? null
}

function selectProvider(mode: ReturnType<typeof getEmailMode>): EmailProvider {
  if (mode === 'sendgrid') return sendgridProvider
  return outboxProvider
}

async function captureOutboundEmail(
  applicationId: string,
  template: EmailTemplateId,
  toEmail: string,
  toName: string,
  rendered: RenderedEmail
): Promise<void> {
  const mode = getEmailMode()
  const userId = await resolveApplicationOwner(applicationId)

  let status: 'captured' | 'sent' | 'failed' = mode === 'outbox' ? 'captured' : 'sent'
  let provider: string = mode
  let error: string | null = null

  if (mode === 'sendgrid') {
    const fromEmail = getEmailFrom()
    if (!fromEmail) {
      status = 'failed'
      error = 'EMAIL_FROM is required when EMAIL_MODE=sendgrid (SENDGRID_FROM_EMAIL is accepted as fallback)'
      console.error(error)
    } else {
      try {
        const result = await sendgridProvider.send({
          to: toEmail,
          toName,
          fromEmail,
          fromName: brand.productName,
          subject: rendered.subject,
          html: rendered.html,
        })
        provider = result.provider
        status = 'sent'
      } catch (err) {
        status = 'failed'
        error = err instanceof Error ? err.message : 'Unknown send error'
        console.error(`Email send failed (${template}) for ${applicationId}:`, error)
      }
    }
  } else {
    await selectProvider(mode).send({
      to: toEmail,
      toName,
      fromEmail: getEmailFrom() ?? 'noreply@invalid.local',
      fromName: brand.productName,
      subject: rendered.subject,
      html: rendered.html,
    })
  }

  const admin = createAdminClient()
  const { error: insertError } = await admin.from('email_outbox').insert({
    user_id: userId,
    application_id: applicationId,
    template,
    to_email: toEmail,
    to_name: toName,
    subject: rendered.subject,
    html: rendered.html,
    action_url: rendered.action_url,
    status,
    provider,
    error,
  })

  if (insertError) {
    console.error(`Failed to write email_outbox for ${applicationId}:`, insertError)
  }
}

export async function sendVideoRequestEmail(
  applicationId: string,
  application: {
    applicant_name: string
    applicant_email: string
    video_token: string
  },
  jobTitle: string
): Promise<void> {
  try {
    const rendered = renderVideoRequestEmail(
      application.applicant_name,
      jobTitle,
      application.video_token
    )
    await captureOutboundEmail(
      applicationId,
      'video_request',
      application.applicant_email,
      application.applicant_name,
      rendered
    )
  } catch (err) {
    console.error(`sendVideoRequestEmail failed for ${applicationId}:`, err)
  }
}

export async function sendInterviewSchedulingEmail(
  applicationId: string,
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string,
  hiringManagerName: string,
  bookingLink: string
): Promise<void> {
  try {
    const rendered = renderInterviewSchedulingEmail(
      application.applicant_name,
      jobTitle,
      hiringManagerName,
      bookingLink
    )
    await captureOutboundEmail(
      applicationId,
      'interview_invite',
      application.applicant_email,
      application.applicant_name,
      rendered
    )
  } catch (err) {
    console.error(`sendInterviewSchedulingEmail failed for ${applicationId}:`, err)
  }
}

export async function sendChroInterviewEmail(
  applicationId: string,
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string,
  bookingLink: string
): Promise<void> {
  try {
    const rendered = renderChroInterviewEmail(
      application.applicant_name,
      jobTitle,
      bookingLink
    )
    await captureOutboundEmail(
      applicationId,
      'chro_interview',
      application.applicant_email,
      application.applicant_name,
      rendered
    )
  } catch (err) {
    console.error(`sendChroInterviewEmail failed for ${applicationId}:`, err)
  }
}

export async function sendRejectionEmail(
  applicationId: string,
  application: {
    applicant_name: string
    applicant_email: string
  },
  jobTitle: string
): Promise<void> {
  try {
    const rendered = renderRejectionEmail(application.applicant_name, jobTitle)
    await captureOutboundEmail(
      applicationId,
      'rejection',
      application.applicant_email,
      application.applicant_name,
      rendered
    )
  } catch (err) {
    console.error(`sendRejectionEmail failed for ${applicationId}:`, err)
  }
}