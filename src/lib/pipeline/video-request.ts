import { v4 as uuidv4 } from 'uuid'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sendRejectionEmail, sendVideoRequestEmail } from '@/lib/email/service'

export async function processVideoRequest(
  adminClient: SupabaseClient,
  applicationId: string
): Promise<void> {
  const { data: application, error } = await adminClient
    .from('applications')
    .select(`
      id, applicant_name, applicant_email, ai_match_tier, application_status,
      form_schemas!inner ( job_title )
    `)
    .eq('id', applicationId)
    .single()

  if (error || !application) {
    throw new Error(`Application not found: ${applicationId}`)
  }

  if (application.application_status !== 'application_received') {
    return
  }

  const formSchema = application.form_schemas as unknown as { job_title: string }
  const tier = application.ai_match_tier

  if (tier === 'Top Match' || tier === 'Good Fit' || tier === 'Average') {
    const videoToken = uuidv4()

    await adminClient
      .from('applications')
      .update({
        video_token: videoToken,
        video_request_sent_at: new Date().toISOString(),
        application_status: 'video_requested',
      })
      .eq('id', applicationId)

    await sendVideoRequestEmail(
      applicationId,
      {
        applicant_name: application.applicant_name,
        applicant_email: application.applicant_email,
        video_token: videoToken,
      },
      formSchema.job_title
    )
  } else {
    await adminClient
      .from('applications')
      .update({ application_status: 'rejected' })
      .eq('id', applicationId)

    await sendRejectionEmail(
      applicationId,
      {
        applicant_name: application.applicant_name,
        applicant_email: application.applicant_email,
      },
      formSchema.job_title
    )
  }
}