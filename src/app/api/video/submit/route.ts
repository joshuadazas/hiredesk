import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

const MAX_ANALYSIS_RETRIES = 2

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { application_id, storage_path } = body

    if (!application_id || !storage_path) {
      return NextResponse.json(
        { error: 'application_id and storage_path are required' },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()

    // Verify application exists and is in video_requested status
    const { data: application, error: fetchError } = await adminClient
      .from('applications')
      .select('id, application_status, form_schema_id')
      .eq('id', application_id)
      .single()

    if (fetchError || !application) {
      return NextResponse.json(
        { error: 'Application not found' },
        { status: 404 }
      )
    }

    if (application.application_status !== 'video_requested') {
      return NextResponse.json(
        { error: 'Video submission is not expected for this application' },
        { status: 400 }
      )
    }

    // Generate a long-lived signed download URL for the video
    const { data: urlData } = await adminClient.storage
      .from('application-videos')
      .createSignedUrl(storage_path, 60 * 60 * 24 * 365) // 1 year

    const videoUrl = urlData?.signedUrl ?? storage_path

    // Update application with video URL and status
    const { error: updateError } = await adminClient
      .from('applications')
      .update({
        video_url: videoUrl,
        application_status: 'video_submitted',
      })
      .eq('id', application_id)

    if (updateError) {
      throw updateError
    }

    // Analyze video synchronously with retry — applicant sees success either way
    await analyzeVideoAndSync(adminClient, application_id, videoUrl)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error submitting video:', error)
    return NextResponse.json(
      { error: 'Failed to submit video' },
      { status: 500 }
    )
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

  // Attempt analysis with retry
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

        // Analysis succeeded — schedule sheets sync and return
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

  // All retries exhausted — video is saved, score stays null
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
