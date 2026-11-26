import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVideoToken } from '@/lib/video/token-auth'

const MAX_ANALYSIS_RETRIES = 2

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { token } = body

    if (!token || typeof token !== 'string') {
      return NextResponse.json({ error: 'token is required' }, { status: 400 })
    }

    const resolved = await resolveVideoToken(token)
    if (!resolved.application) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      )
    }

    const adminClient = createAdminClient()
    const applicationId = resolved.application.id
    const storagePath = `${applicationId}/video.mp4`

    const { data: urlData } = await adminClient.storage
      .from('application-videos')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365)

    const videoUrl = urlData?.signedUrl ?? storagePath

    const { error: updateError } = await adminClient
      .from('applications')
      .update({
        video_url: videoUrl,
        application_status: 'video_submitted',
      })
      .eq('id', applicationId)

    if (updateError) {
      throw updateError
    }

    await analyzeVideoAndSync(adminClient, applicationId, videoUrl)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error submitting video:', error)
    return NextResponse.json({ error: 'Failed to submit video' }, { status: 500 })
  }
}

async function analyzeVideoAndSync(
  adminClient: ReturnType<typeof createAdminClient>,
  applicationId: string,
  videoUrl: string
) {
  const apiUrl = process.env.VIDEO_ANALYSIS_API_URL
  if (!apiUrl) {
    console.warn('VIDEO_ANALYSIS_API_URL not set, skipping video analysis')
    await scheduleSheetsSyncJob(adminClient, applicationId)
    return
  }

  for (let attempt = 1; attempt <= MAX_ANALYSIS_RETRIES; attempt++) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_url: videoUrl }),
      })

      if (response.ok) {
        const analysis = await response.json()
        const videoScore = Math.round(
          analysis.pronunciation_metrics?.Overall ?? analysis.score ?? 0
        )
        await adminClient
          .from('applications')
          .update({
            video_analysis: analysis,
            video_score: videoScore || null,
          })
          .eq('id', applicationId)

        await scheduleSheetsSyncJob(adminClient, applicationId)
        return
      }

      console.error(
        `Video analysis API returned ${response.status} (attempt ${attempt}/${MAX_ANALYSIS_RETRIES})`
      )
    } catch (err) {
      console.error(
        `Video analysis request failed (attempt ${attempt}/${MAX_ANALYSIS_RETRIES}):`,
        err
      )
    }
  }

  console.error(`Video analysis failed after ${MAX_ANALYSIS_RETRIES} attempts for ${applicationId}`)
  await scheduleSheetsSyncJob(adminClient, applicationId)
}

async function scheduleSheetsSyncJob(
  adminClient: ReturnType<typeof createAdminClient>,
  applicationId: string
) {
  await adminClient.from('scheduled_jobs').insert({
    job_type: 'sheets_sync',
    application_id: applicationId,
    scheduled_at: new Date().toISOString(),
  })
}