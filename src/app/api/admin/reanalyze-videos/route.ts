import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export const maxDuration = 300

const MAX_RETRIES = 2

export async function POST(request: NextRequest) {
  // Verify cron secret (reuse same auth as cron jobs)
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const apiUrl = process.env.VIDEO_ANALYSIS_API_URL
  if (!apiUrl) {
    return NextResponse.json(
      { error: 'VIDEO_ANALYSIS_API_URL is not configured' },
      { status: 500 }
    )
  }

  const adminClient = createAdminClient()

  // Find all applications with a video but no analysis
  const { data: applications, error } = await adminClient
    .from('applications')
    .select('id, video_url, applicant_name')
    .not('video_url', 'is', null)
    .is('video_analysis', null)

  if (error) {
    return NextResponse.json({ error: 'Failed to query applications' }, { status: 500 })
  }

  if (!applications || applications.length === 0) {
    return NextResponse.json({ message: 'No videos pending analysis', processed: 0 })
  }

  const results: { id: string; name: string; status: string; score?: number }[] = []

  for (const app of applications) {
    let succeeded = false

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ video_url: app.video_url }),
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
            .eq('id', app.id)

          results.push({ id: app.id, name: app.applicant_name, status: 'analyzed', score: videoScore })
          succeeded = true
          break
        }

        console.error(
          `Video analysis returned ${response.status} for ${app.id} (attempt ${attempt}/${MAX_RETRIES})`
        )
      } catch (err) {
        console.error(
          `Video analysis failed for ${app.id} (attempt ${attempt}/${MAX_RETRIES}):`, err
        )
      }
    }

    if (!succeeded) {
      results.push({ id: app.id, name: app.applicant_name, status: 'failed' })
    }
  }

  const analyzed = results.filter(r => r.status === 'analyzed').length
  const failed = results.filter(r => r.status === 'failed').length

  return NextResponse.json({
    total: applications.length,
    analyzed,
    failed,
    results,
  })
}
