# Vercel Cron Implementation for 24-Hour Delay

## Overview

Use Vercel Cron (every 15 minutes) to process video request emails with 0-15 minute variance from exact 24 hours.

## Architecture

```
Application Submitted
    ↓
Background AI Ranking (immediate)
    ↓
Insert scheduled_jobs record (scheduled_at = NOW() + 24h)
    ↓
Vercel Cron runs every 15 minutes
    ↓
Check for pending jobs WHERE scheduled_at <= NOW()
    ↓
Process: Send email + Sync to Sheets
```

## Database Schema

Already covered in WORKFLOW-video-collection-v2.md Phase 1.

Key table: `scheduled_jobs`

```sql
CREATE TABLE scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL CHECK (job_type IN ('video_request', 'sheets_sync')),
  application_id UUID REFERENCES applications(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  executed_at TIMESTAMPTZ,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_scheduled_jobs_pending ON scheduled_jobs(scheduled_at)
  WHERE status = 'pending';
```

## Vercel Cron Configuration

**File**: `vercel.json`

```json
{
  "crons": [
    {
      "path": "/api/cron/process-scheduled-jobs",
      "schedule": "*/15 * * * *"
    }
  ]
}
```

**Explanation**:
- `*/15 * * * *` = Every 15 minutes
- Alternative: `*/5 * * * *` for 5-min intervals (requires Pro plan)
- Daily invocations: 96 (fits Hobby plan's 100 limit)

## Environment Variables

```bash
# Existing
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
NEXT_PUBLIC_APP_URL=

# New for video workflow
CRON_SECRET=<generate-random-secret>
SENDGRID_API_KEY=<your-sendgrid-api-key>
SENDGRID_FROM_EMAIL=noreply@yourdomain.com
GOOGLE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'
GOOGLE_SHEETS_HIRING_PIPELINE_ID=<spreadsheet-id>
VIDEO_ANALYSIS_API_URL=https://video-talent-analyzer-576128889024.us-central1.run.app/analyze
```

## SendGrid Email Service Setup

**Prerequisites:**
1. Create SendGrid account at https://sendgrid.com/
2. Verify sender email address or domain
3. Create API key with "Mail Send" permissions

**Steps:**
1. Navigate to Settings → API Keys
2. Create API Key with "Mail Send" access
3. Copy API key to `SENDGRID_API_KEY` environment variable
4. Set `SENDGRID_FROM_EMAIL` to your verified sender email

**Email Service Implementation:**

**File**: `src/lib/email/service.ts`

```typescript
import sgMail from '@sendgrid/mail'

sgMail.setApiKey(process.env.SENDGRID_API_KEY || '')

export async function sendVideoRequestEmail(application: any, videoToken: string) {
  const jobTitle = application.form_schemas.job_requisitions.title
  const videoUrl = `${process.env.NEXT_PUBLIC_APP_URL}/video-submit/${videoToken}`

  await sgMail.send({
    to: application.applicant_email,
    from: {
      email: process.env.SENDGRID_FROM_EMAIL || 'noreply@hiredesk.com',
      name: 'HireDesk Hiring Team'
    },
    subject: `Next Steps - ${jobTitle} Application`,
    html: `<!-- Email template -->`
  })
}

export async function sendRejectionEmail(application: any) {
  const jobTitle = application.form_schemas.job_requisitions.title

  await sgMail.send({
    to: application.applicant_email,
    from: {
      email: process.env.SENDGRID_FROM_EMAIL || 'noreply@hiredesk.com',
      name: 'HireDesk Hiring Team'
    },
    subject: `Update on Your ${jobTitle} Application`,
    html: `<!-- Email template -->`
  })
}
```

**Install SendGrid SDK:**
```bash
npm install @sendgrid/mail
```

## Implementation Files

### 1. Application Submission (Updated)

**File**: `src/app/api/applications/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rankApplicationV2 } from '@/lib/ai/ranking-v2'
import type { Segment } from '@/types/database'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      form_schema_id,
      applicant_email,
      applicant_name,
      responses
    } = body

    const supabase = createAdminClient()

    // Fetch job requisition for ranking context
    const { data: formSchema } = await supabase
      .from('form_schemas')
      .select(`
        *,
        job_requisitions (
          id,
          title,
          department,
          jd_text,
          required_skills,
          preferred_skills,
          min_salary,
          max_salary
        )
      `)
      .eq('id', form_schema_id)
      .single()

    if (!formSchema) {
      return NextResponse.json(
        { error: 'Form not found' },
        { status: 404 }
      )
    }

    // Insert application
    const { data: application, error } = await supabase
      .from('applications')
      .insert({
        form_schema_id,
        applicant_email,
        applicant_name,
        responses,
        ranking_status: 'pending',
        application_status: 'pending_review'
      })
      .select()
      .single()

    if (error) {
      console.error('Insert error:', error)
      return NextResponse.json(
        { error: 'Failed to submit application' },
        { status: 500 }
      )
    }

    // Trigger background ranking (immediate, fire-and-forget)
    rankApplicationAsync(
      application.id,
      formSchema.job_requisitions,
      responses
    ).catch(err => {
      console.error('Background ranking failed:', err)
    })

    // Schedule video request for exactly 24 hours later
    await scheduleVideoRequest(application.id)

    return NextResponse.json({
      success: true,
      application_id: application.id,
      message: 'Application submitted successfully. We review applications weekly and will get back to you within 5-7 days.'
    })

  } catch (error) {
    console.error('Submission error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Background ranking function
async function rankApplicationAsync(
  applicationId: string,
  jobRequisition: any,
  responses: any
) {
  const supabase = createAdminClient()

  try {
    await supabase
      .from('applications')
      .update({ ranking_status: 'processing' })
      .eq('id', applicationId)

    const rankingResult = await rankApplicationV2(
      jobRequisition.jd_text,
      jobRequisition.required_skills || [],
      jobRequisition.preferred_skills || [],
      responses,
      {
        min_salary: jobRequisition.min_salary,
        max_salary: jobRequisition.max_salary
      }
    )

    const segment: Segment =
      rankingResult.overall_score >= 80 ? 'Top Match' :
      rankingResult.overall_score >= 60 ? 'Good Fit' :
      'Not a Fit'

    await supabase
      .from('applications')
      .update({
        ranking_status: 'completed',
        ranking_data: rankingResult,
        ai_score: rankingResult.overall_score,
        segment: segment
      })
      .eq('id', applicationId)

    console.log(`Ranking completed: ${segment} (${rankingResult.overall_score})`)

  } catch (error) {
    console.error('Ranking error:', error)
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId)
  }
}

// Schedule video request for 24 hours later
async function scheduleVideoRequest(applicationId: string) {
  const supabase = createAdminClient()
  const scheduledTime = new Date()
  scheduledTime.setHours(scheduledTime.getHours() + 24)

  await supabase
    .from('scheduled_jobs')
    .insert({
      job_type: 'video_request',
      application_id: applicationId,
      scheduled_at: scheduledTime.toISOString(),
      status: 'pending'
    })
}
```

### 2. Cron Job Handler

**File**: `src/app/api/cron/process-scheduled-jobs/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendVideoRequestEmail, sendRejectionEmail } from '@/lib/email/service'
import { syncToGoogleSheets } from '@/lib/sheets/sync'

export async function GET(request: NextRequest) {
  // Verify cron secret to prevent unauthorized access
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createAdminClient()

  try {
    // Fetch pending jobs scheduled before now
    const { data: pendingJobs, error } = await supabase
      .from('scheduled_jobs')
      .select('*')
      .eq('status', 'pending')
      .lte('scheduled_at', new Date().toISOString())
      .order('scheduled_at', { ascending: true })
      .limit(50)

    if (error) throw error

    const results = {
      processed: 0,
      succeeded: 0,
      failed: 0
    }

    for (const job of pendingJobs || []) {
      try {
        // Mark as running
        await supabase
          .from('scheduled_jobs')
          .update({ status: 'running' })
          .eq('id', job.id)

        // Execute job based on type
        switch (job.job_type) {
          case 'video_request':
            await processVideoRequest(job.application_id)
            break
          case 'sheets_sync':
            await processSheetsSync(job.application_id)
            break
          default:
            throw new Error(`Unknown job type: ${job.job_type}`)
        }

        // Mark as completed
        await supabase
          .from('scheduled_jobs')
          .update({
            status: 'completed',
            executed_at: new Date().toISOString()
          })
          .eq('id', job.id)

        results.succeeded++

      } catch (jobError) {
        console.error(`Job ${job.id} failed:`, jobError)

        // Mark as failed with error message
        await supabase
          .from('scheduled_jobs')
          .update({
            status: 'failed',
            error_message: jobError instanceof Error ? jobError.message : 'Unknown error',
            executed_at: new Date().toISOString()
          })
          .eq('id', job.id)

        results.failed++
      }

      results.processed++
    }

    return NextResponse.json({
      success: true,
      results
    })

  } catch (error) {
    console.error('Cron job error:', error)
    return NextResponse.json(
      { error: 'Cron execution failed' },
      { status: 500 }
    )
  }
}

// Process video request job
async function processVideoRequest(applicationId: string) {
  const supabase = createAdminClient()

  // Fetch application with ranking data
  const { data: application } = await supabase
    .from('applications')
    .select('*, form_schemas!inner(slug, job_requisitions!inner(title))')
    .eq('id', applicationId)
    .single()

  if (!application) {
    throw new Error('Application not found')
  }

  // Only send video request to Top Match or Good Fit
  const shouldSendVideo = application.ai_match_tier === 'Top Match' || application.ai_match_tier === 'Good Fit'
  if (!shouldSendVideo) {
    // Send rejection email
    await sendRejectionEmail(application)

    // Update status
    await supabase
      .from('applications')
      .update({
        application_status: 'rejected'
      })
      .eq('id', applicationId)

    // Sync to Google Sheets
    await syncToGoogleSheets(application)

    return
  }

  // Generate unique video submission token
  const videoToken = crypto.randomUUID()

  // Send video request email
  await sendVideoRequestEmail(application, videoToken)

  // Update application
  await supabase
    .from('applications')
    .update({
      video_token: videoToken,
      video_request_sent_at: new Date().toISOString(),
      application_status: 'video_requested'
    })
    .eq('id', applicationId)

  // Sync to Google Sheets
  await syncToGoogleSheets(application)
}

// Process sheets sync job
async function processSheetsSync(applicationId: string) {
  const supabase = createAdminClient()

  const { data: application } = await supabase
    .from('applications')
    .select('*, form_schemas!inner(job_requisitions!inner(*))')
    .eq('id', applicationId)
    .single()

  if (!application) {
    throw new Error('Application not found')
  }

  await syncToGoogleSheets(application)
}
```

### 3. Updated TypeScript Types for Video Analysis

**File**: `src/types/database.ts`

**Add/Update:**

```typescript
// Video analysis result from actual API
export interface VideoAnalysisResult {
  Profile: string      // Multiline string with candidate analysis
  Transcript: string   // Full video transcript
  Accuracy: number     // 0-100
  Fluency: number      // 0-100
  Overall: number      // 0-100 (this becomes video_score)
}

// Update applications table
applications: {
  Row: {
    // ... existing fields
    ranking_status: 'pending' | 'processing' | 'completed' | 'failed'
    ranking_data: Json | null
    ai_score: number | null
    segment: 'Top Match' | 'Good Fit' | 'Not a Fit' | null
    video_token: string | null
    video_request_sent_at: string | null
    video_url: string | null
    video_analysis: Json | null  // VideoAnalysisResult[] (array!)
    video_score: number | null   // Overall score from video_analysis[0].Overall
    sheets_sync_status: 'pending' | 'synced' | 'failed'
    sheets_row_id: number | null
    application_status: 'pending_review' | 'video_requested' | 'video_submitted' | 'rejected' | 'interview_scheduled' | 'hired'
  }
}
```

### 4. Video Analysis API Integration

**File**: `src/app/api/video/submit/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import type { VideoAnalysisResult } from '@/types/database'

export async function POST(request: NextRequest) {
  try {
    const { applicationId, videoUrl } = await request.json()

    if (!applicationId || !videoUrl) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()

    // Update application with video URL
    const { error } = await supabase
      .from('applications')
      .update({
        video_url: videoUrl,
        application_status: 'video_submitted'
      })
      .eq('id', applicationId)

    if (error) {
      console.error('Update error:', error)
      return NextResponse.json(
        { error: 'Failed to submit video' },
        { status: 500 }
      )
    }

    // Trigger video analysis (fire-and-forget)
    analyzeVideoAsync(applicationId, videoUrl).catch(err => {
      console.error('Video analysis failed:', err)
    })

    return NextResponse.json({
      success: true,
      message: 'Video submitted successfully'
    })

  } catch (error) {
    console.error('Submission error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Background video analysis
async function analyzeVideoAsync(applicationId: string, videoUrl: string) {
  const supabase = createAdminClient()

  try {
    // Call video analysis API
    const analysisRes = await fetch(
      process.env.VIDEO_ANALYSIS_API_URL!,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_url: videoUrl }),
        signal: AbortSignal.timeout(120000) // 2 minute timeout
      }
    )

    if (!analysisRes.ok) {
      throw new Error(`Analysis API returned ${analysisRes.status}`)
    }

    const analysisData: VideoAnalysisResult[] = await analysisRes.json()

    // API returns array, take first element
    const analysis = analysisData[0]

    if (!analysis) {
      throw new Error('No analysis data returned')
    }

    // Update application with analysis
    // video_score = Overall score from API
    await supabase
      .from('applications')
      .update({
        video_analysis: analysisData, // Store full array
        video_score: Math.round(analysis.Overall) // Round to integer
      })
      .eq('id', applicationId)

    // Schedule Google Sheets sync
    await supabase
      .from('scheduled_jobs')
      .insert({
        job_type: 'sheets_sync',
        application_id: applicationId,
        scheduled_at: new Date().toISOString(),
        status: 'pending'
      })

    console.log(`Video analysis completed for ${applicationId}: ${analysis.Overall}/100`)

  } catch (error) {
    console.error('Video analysis error:', error)

    // Don't fail the whole process, just log
    // Sheets will show empty Video Score column
  }
}
```

## Google Sheets Integration

Already covered in WORKFLOW-video-collection-v2.md Phase 5, but key mapping:

```typescript
// In syncToGoogleSheets function
const rowData = [
  application.applicant_name,                    // Name
  application.responses?.linkedin || '',         // LinkedIn
  application.applicant_email,                   // Email
  application.ai_score || '',                    // AI Score
  application.video_score || '',                 // Video Score (from Overall)
  application.ai_match_tier || 'Pending Review',  // Segment (from existing tier)
  mapApplicationStatus(application.application_status), // Status
  ''                                             // HM Comments (empty)
]
```

## Precision Analysis

**Vercel Cron: Every 15 minutes**

Example timeline:
```
2:00:00 PM - Application submitted
2:00:00 PM - Scheduled job created (scheduled_at = 2:00 PM next day)
...
[Next day]
1:45:00 PM - Cron runs, job not due yet
2:00:00 PM - Cron runs, processes job ✅ (exactly 24h)
```

**Worst case:**
```
2:00:01 PM - Application submitted
2:00:00 PM - Scheduled job created (scheduled_at = 2:00:01 PM next day)
...
[Next day]
2:00:00 PM - Cron runs, job not due yet (1 second early)
2:15:00 PM - Cron runs, processes job ✅ (24h 14m 59s)
```

**Variance: 0 to +14m 59s** (realistically ±15 min is acceptable)

## Deployment Checklist

- [ ] Run database migration (Phase 1 from workflow)
- [ ] Add `video_token` column to applications table
- [ ] Create `vercel.json` with cron configuration
- [ ] Set `CRON_SECRET` environment variable
- [ ] Deploy to Vercel (cron auto-activates)
- [ ] Test with `/api/cron/process-scheduled-jobs` endpoint
- [ ] Monitor Vercel dashboard for cron execution logs

## Testing

### Local Testing
```bash
# Simulate cron execution
curl http://localhost:3000/api/cron/process-scheduled-jobs \
  -H "Authorization: Bearer your-cron-secret"
```

### Production Testing
```bash
# Vercel provides a test button in dashboard
# Or manually trigger via curl with production URL
```

## Monitoring

**Vercel Dashboard:**
- Cron → View execution history
- Logs → Filter by cron invocations
- Metrics → Track success/failure rates

**Database Queries:**
```sql
-- Check pending jobs
SELECT * FROM scheduled_jobs
WHERE status = 'pending'
ORDER BY scheduled_at;

-- Check failed jobs
SELECT * FROM scheduled_jobs
WHERE status = 'failed'
ORDER BY created_at DESC;

-- Check average processing time
SELECT
  AVG(EXTRACT(EPOCH FROM (executed_at - scheduled_at))) as avg_delay_seconds
FROM scheduled_jobs
WHERE status = 'completed';
```

## Cost

**Vercel Hobby Plan (Free):**
- 100 cron invocations/day
- Every 15 min = 96 invocations/day ✅
- Cost: $0

**Vercel Pro Plan ($20/mo):**
- 1000 cron invocations/day
- Can run every 5 min if needed (288/day)
