import { createAdminClient } from '@/lib/supabase/server'

export const TOKEN_EXPIRY_HOURS = 48

export type VideoTokenApplication = {
  id: string
  application_status: string
  video_request_sent_at: string | null
}

export async function resolveVideoToken(
  token: string
): Promise<
  | { application: VideoTokenApplication; error: null; status: number }
  | { application: null; error: string; status: number }
> {
  const adminClient = createAdminClient()

  const { data: application, error } = await adminClient
    .from('applications')
    .select('id, application_status, video_request_sent_at')
    .eq('video_token', token)
    .single()

  if (error || !application) {
    return { application: null, error: 'Invalid or expired token', status: 404 }
  }

  if (application.application_status === 'video_submitted') {
    return { application: null, error: 'Video has already been submitted', status: 410 }
  }

  if (application.video_request_sent_at) {
    const sentAt = new Date(application.video_request_sent_at)
    const expiresAt = new Date(sentAt.getTime() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000)
    if (new Date() > expiresAt) {
      return { application: null, error: 'This video request has expired', status: 410 }
    }
  }

  if (application.application_status !== 'video_requested') {
    return {
      application: null,
      error: 'Video upload is not expected for this application',
      status: 400,
    }
  }

  return { application, error: null, status: 200 }
}