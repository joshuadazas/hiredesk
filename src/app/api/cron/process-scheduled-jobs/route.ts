import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { processVideoRequest } from '@/lib/pipeline/video-request'
import { verifyCronBearer } from '@/lib/auth/cron-auth'

export const maxDuration = 60

export async function GET(request: NextRequest) {
  const authError = verifyCronBearer(request.headers.get('authorization'))
  if (authError) {
    return authError
  }

  const adminClient = createAdminClient()

  const staleRankingCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString()
  const { error: staleError } = await adminClient
    .from('applications')
    .update({ ranking_status: 'failed' })
    .eq('ranking_status', 'processing')
    .lt('updated_at', staleRankingCutoff)

  if (staleError) {
    console.error('Failed to sweep stale rankings:', staleError)
  }

  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
  await adminClient.from('email_outbox').delete().lt('created_at', cutoff)

  const jobType = request.nextUrl.searchParams.get('job_type')

  let query = adminClient
    .from('scheduled_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(50)

  if (jobType) {
    query = query.eq('job_type', jobType)
  }

  const { data: jobs, error } = await query

  if (error) {
    console.error('Failed to fetch scheduled jobs:', error)
    return NextResponse.json({ error: 'Failed to fetch jobs' }, { status: 500 })
  }

  if (!jobs || jobs.length === 0) {
    return NextResponse.json({ processed: 0 })
  }

  let processed = 0
  let failed = 0

  for (const job of jobs) {
    await adminClient.from('scheduled_jobs').update({ status: 'running' }).eq('id', job.id)

    try {
      switch (job.job_type) {
        case 'video_request':
          await processVideoRequest(adminClient, job.application_id)
          break
        default:
          // Legacy job types from removed integrations — complete without action
          break
      }

      await adminClient
        .from('scheduled_jobs')
        .update({ status: 'completed', executed_at: new Date().toISOString() })
        .eq('id', job.id)

      processed++
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error'
      console.error(`Job ${job.id} (${job.job_type}) failed:`, errorMessage)

      await adminClient
        .from('scheduled_jobs')
        .update({
          status: 'failed',
          executed_at: new Date().toISOString(),
          error_message: errorMessage,
        })
        .eq('id', job.id)

      failed++
    }
  }

  return NextResponse.json({ processed, failed, total: jobs.length })
}