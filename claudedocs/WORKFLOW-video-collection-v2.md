# Video Collection Implementation Workflow V2

## Feature Overview

**Goal**: Post-application AI ranking with 24-hour delay, conditional video requests for qualified candidates, and Google Sheets hiring pipeline integration.

**User Story**: As a Hiring Manager, I want applicants to submit their application first, then have AI rank them in the background. Qualified candidates (Top Match / Good Fit) appear in my Google Sheets pipeline immediately. After 24 hours, those candidates receive a video request email, and the pipeline row updates when the video is submitted.

**Key UX Principles**:
- 24-hour delay between application and video request email (impression of personal review)
- Immediate pipeline visibility for qualified candidates (hiring manager sees them in ~1 min)
- Only Top Match / Good Fit flow to Google Sheets (no clutter from unqualified applicants)

**External Integration**:
- Video Talent Analyzer API: `https://video-talent-analyzer-576128889024.us-central1.run.app/analyze`
- Google Sheets API: Hiring pipeline tracking
- SendGrid: Email delivery

---

## System Architecture

```
Form Published
    ↓
Google Sheet created ("Hiring Pipeline - [Job Title]")
    ↓
Application Submitted
    ↓
Background AI Ranking (~1 min, async)
    ↓
Check ai_match_tier
    ↓
┌──────────────────────────────────┬─────────────────────────────────┐
│ Top Match / Good Fit             │ Average / Low Fit               │
├──────────────────────────────────┼─────────────────────────────────┤
│ ✅ Sync to Google Sheets (now)   │ ❌ Do NOT sync to Sheets        │
│ ⏳ Wait 24 hours                 │ ⏳ Wait 24 hours                │
│ 📧 Send video request email     │ 📧 Send rejection email         │
│                                  │ ✅ Done                         │
├──────────────────────────────────┤                                 │
│ Video Submitted                  │                                 │
│    ↓                             │                                 │
│ Video AI Analysis                │                                 │
│    ↓                             │                                 │
│ 🔄 Update Google Sheets row     │                                 │
│   (add Video Score)              │                                 │
└──────────────────────────────────┴─────────────────────────────────┘
```

---

## Google Sheets Schema

**Sheet Created**: When form is published (empty sheet with headers ready)
**Rows Added**: Immediately after AI ranking completes (Top Match / Good Fit only)
**Rows Updated**: When video is submitted and analyzed (adds Video Score)

**Sheet Name**: `Hiring Pipeline - [Job Title]`

| Column | Type | Source | Description |
|--------|------|--------|-------------|
| Name | Text | Application | Applicant full name |
| LinkedIn | URL | Application | LinkedIn profile URL |
| Email | Email | Application | Contact email |
| AI Score | Number (0-100) | Ranking API | Overall ranking score |
| Video Score | Number (0-100) | Video API | Video analysis overall score |
| Segment | Text | Ranking API | "Top Match" \| "Good Fit" \| "Average" \| "Low Fit" (from ai_match_tier) |
| Status | Text | System | "Pending Review" \| "Video Requested" \| "Video Submitted" \| "Rejected" \| "Interview Scheduled" |
| HM Comments | Text | Manual | Hiring manager notes |

**Additional Metadata Columns** (optional):
- Application Date
- Video Request Sent
- Video Submitted Date
- Video Analysis Link (URL to detailed analysis)

---

## Implementation Phases

### Phase 1: Database Schema Extensions

**Objective**: Extend existing schema to support background processing, scheduling, and Google Sheets sync

#### 1.1 Applications Table Extensions

**File**: `supabase-video-v2-migration.sql`

```sql
-- Add new columns to applications table
-- Note: ranking_status, ai_score, ai_match_tier already exist
-- Only add these new columns for video workflow:

ALTER TABLE applications
  ADD COLUMN video_token TEXT UNIQUE,
  ADD COLUMN video_request_sent_at TIMESTAMPTZ,
  ADD COLUMN video_url TEXT,
  ADD COLUMN video_analysis JSONB,
  ADD COLUMN video_score INTEGER CHECK (video_score >= 0 AND video_score <= 100),
  ADD COLUMN sheets_sync_status TEXT DEFAULT 'pending'
    CHECK (sheets_sync_status IN ('pending', 'synced', 'failed')),
  ADD COLUMN sheets_row_id INTEGER,
  ADD COLUMN application_status TEXT DEFAULT 'pending_review'
    CHECK (application_status IN (
      'pending_review',
      'video_requested',
      'video_submitted',
      'rejected',
      'interview_scheduled',
      'hired'
    ));

-- Create index for background job queries
CREATE INDEX idx_applications_ranking_status ON applications(ranking_status);
CREATE INDEX idx_applications_video_request ON applications(video_request_sent_at)
  WHERE video_request_sent_at IS NOT NULL;
CREATE INDEX idx_applications_sheets_sync ON applications(sheets_sync_status);

-- Create scheduled jobs tracking table
CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL CHECK (job_type IN ('ranking', 'video_request', 'sheets_sync')),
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

#### 1.2 TypeScript Type Updates

**File**: `src/types/database.ts`

```typescript
// Application status types (note: ai_match_tier already defined in existing types)
export type ApplicationStatus =
  | 'pending_review'
  | 'video_requested'
  | 'video_submitted'
  | 'rejected'
  | 'interview_scheduled'
  | 'hired'

// Helper to map ai_match_tier to simplified segments for video workflow
export function getSegmentForVideo(tier: string): 'Send Video' | 'Reject' {
  return (tier === 'Top Match' || tier === 'Good Fit') ? 'Send Video' : 'Reject'
}

// Ranking data structure (from existing ranking-v2.ts)
export interface RankingData {
  overall_score: number
  segment: Segment
  analysis: {
    text_evidence: {
      score: number
      matched_keywords: string[]
      relevant_excerpts: string[]
      assessment: string
    }
    tool_proficiency: {
      score: number
      tools_mentioned: Array<{ tool: string; proficiency: string }>
      assessment: string
    }
    writing_quality: {
      score: number
      strengths: string[]
      concerns: string[]
      assessment: string
    }
  }
  recommendation: string
  red_flags: string[]
}

// Video analysis structure (actual API response format)
export interface VideoAnalysisResult {
  Profile: string      // Multiline string with candidate analysis
  Transcript: string   // Full video transcript
  Accuracy: number     // 0-100
  Fluency: number      // 0-100
  Overall: number      // 0-100 (this becomes video_score)
}

// Note: API returns an ARRAY: VideoAnalysisResult[]
// Store full array in video_analysis column
// Extract Overall score to video_score column

// Scheduled job
export interface ScheduledJob {
  id: string
  job_type: 'ranking' | 'video_request' | 'sheets_sync'
  application_id: string
  scheduled_at: string
  executed_at?: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  error_message?: string
  created_at: string
}

// Update applications table types (add these to existing)
applications: {
  Row: {
    // ... existing fields (ranking_status, ai_score, ai_match_tier already exist)
    video_token: string | null
    video_request_sent_at: string | null
    video_url: string | null
    video_analysis: Json | null  // VideoAnalysisResult[] when parsed
    video_score: number | null
    sheets_sync_status: 'pending' | 'synced' | 'failed'
    sheets_row_id: number | null
    application_status: ApplicationStatus
  }
  Insert: {
    // ... existing fields
    video_token?: string | null
    video_request_sent_at?: string | null
    video_url?: string | null
    video_analysis?: Json | null
    video_score?: number | null
    sheets_sync_status?: 'pending' | 'synced' | 'failed'
    sheets_row_id?: number | null
    application_status?: ApplicationStatus
  }
  Update: {
    // ... existing fields
    ranking_status?: RankingStatus
    ranking_data?: Json | null
    ai_score?: number | null
    segment?: Segment | null
    video_request_sent_at?: string | null
    video_url?: string | null
    video_analysis?: Json | null
    video_score?: number | null
    sheets_sync_status?: 'pending' | 'synced' | 'failed'
    sheets_row_id?: number | null
    application_status?: ApplicationStatus
  }
}
```

---

### Phase 2: Video Workflow Integration

**Status**: ✅ Background AI ranking already implemented in `src/app/api/applications/route.ts`

**Objective**: Add video workflow scheduling to existing application submission flow

**What's Already Done**:
- ✅ Background AI ranking with `triggerRanking()` function
- ✅ Next.js `after()` for non-blocking execution
- ✅ Stores `ai_score`, `ai_match_tier`, `ai_reasoning` in database
- ✅ Uses `rankCandidateV2Safe` from `ranking-v2.ts`

**What Needs to Be Added**:
1. Schedule 24-hour video request job after submission
2. Add new database columns for video workflow (see Phase 1)

**Note**: No need for separate `segment` column - `ai_match_tier` already has:
- "Top Match" → Send video request
- "Good Fit" → Send video request
- "Average" / "Low Fit" → Send rejection email

#### 2.1 Update Application Submission API (Additions Only)

**File**: `src/app/api/applications/route.ts`

**Add these changes to existing POST handler**:

```typescript
// 1. ADD: After successful application insert, schedule video request
export async function POST(request: NextRequest) {
  // ... existing code for inserting application ...

  // EXISTING: Background ranking already runs via after()
  // MODIFY: Add Sheets sync + video scheduling after ranking completes
  after(async () => {
    try {
      await triggerRanking(adminClient, data.id, form_schema_id, responses)

      // NEW: After ranking completes, sync Top Match/Good Fit to Sheets
      await syncQualifiedToSheets(adminClient, data.id)

      // NEW: Schedule video request for 24 hours later
      await scheduleVideoRequest(adminClient, data.id)
    } catch (err) {
      console.error(`Post-application pipeline failed for ${data.id}:`, err)
    }
  })

  return NextResponse.json({ success: true })
}

// NEW: Sync qualified candidates to Google Sheets immediately after ranking
async function syncQualifiedToSheets(supabase: SupabaseClient, applicationId: string) {
  // Fetch application with ranking results
  const { data: application } = await supabase
    .from('applications')
    .select('*, form_schemas!inner(slug, job_requisitions!inner(title))')
    .eq('id', applicationId)
    .single()

  if (!application) return

  // Only sync Top Match and Good Fit to pipeline
  if (application.ai_match_tier !== 'Top Match' && application.ai_match_tier !== 'Good Fit') {
    return  // Average/Low Fit don't go to Sheets
  }

  await syncToGoogleSheets(application)
}

// NEW: Schedule video request for 24 hours later
async function scheduleVideoRequest(supabase: SupabaseClient, applicationId: string) {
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

---

### Phase 3: Scheduled Job Runner (Vercel Cron)

**Objective**: Execute scheduled tasks (video requests, sheets sync) via Vercel Cron

#### 3.1 Cron Configuration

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

**Explanation**: Runs every 15 minutes to check for pending scheduled jobs.

#### 3.2 Cron Job Handler

**File**: `src/app/api/cron/process-scheduled-jobs/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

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

  // Check ai_match_tier to decide action
  // 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit'
  const shouldSendVideo = application.ai_match_tier === 'Top Match' || application.ai_match_tier === 'Good Fit'

  if (!shouldSendVideo) {
    // Average/Low Fit → Send rejection email only (NOT synced to Sheets)
    await sendRejectionEmail(application)

    await supabase
      .from('applications')
      .update({ application_status: 'rejected' })
      .eq('id', applicationId)

    return
  }

  // Top Match/Good Fit → Send video request email
  // Note: These candidates are ALREADY in Google Sheets (synced immediately after ranking)
  const videoToken = crypto.randomUUID()

  await sendVideoRequestEmail(application, videoToken)

  // Update application with video token and status
  await supabase
    .from('applications')
    .update({
      video_token: videoToken,
      video_request_sent_at: new Date().toISOString(),
      application_status: 'video_requested'
    })
    .eq('id', applicationId)

  // Update existing Sheets row with new status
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

**Environment Variables**:
```bash
CRON_SECRET=<random-secret-for-vercel-cron>
```

---

### Phase 4: Email Notification System

**Objective**: Send conditional emails based on AI ranking segment

#### 4.1 Email Service Setup

**File**: `src/lib/email/service.ts`

**Using SendGrid**
```typescript
import sgMail from '@sendgrid/mail'

sgMail.setApiKey(process.env.SENDGRID_API_KEY || '')

export async function sendVideoRequestEmail(
  application: any,
  videoToken: string
) {
  const jobTitle = application.form_schemas.job_requisitions.title
  const videoUrl = `${process.env.NEXT_PUBLIC_APP_URL}/video-submit/${videoToken}`

  await sgMail.send({
    to: application.applicant_email,
    from: {
      email: process.env.SENDGRID_FROM_EMAIL || 'noreply@hiredesk.com',
      name: 'HireDesk Hiring Team'
    },
    subject: `Next Steps - ${jobTitle} Application`,
    html: `
      <h2>Hi ${application.applicant_name},</h2>

      <p>Thank you for your interest in the <strong>${jobTitle}</strong> position!</p>

      <p>We've reviewed your application and would like to learn more about you through a brief video introduction.</p>

      <p><strong>What to do next:</strong></p>
      <ol>
        <li>Click the link below to record a 2-3 minute video</li>
        <li>Introduce yourself and share why you're interested in this role</li>
        <li>Tell us about your relevant experience</li>
      </ol>

      <p><a href="${videoUrl}" style="display: inline-block; padding: 12px 24px; background: #0070f3; color: white; text-decoration: none; border-radius: 6px;">Record Video Introduction</a></p>

      <p><strong>Please submit your video within 48 hours.</strong></p>

      <p>We look forward to hearing from you!</p>

      <p>Best regards,<br>The Hiring Team</p>
    `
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
    html: `
      <h2>Hi ${application.applicant_name},</h2>

      <p>Thank you for taking the time to apply for the <strong>${jobTitle}</strong> position.</p>

      <p>After careful review, we've decided to move forward with other candidates whose qualifications more closely match our current needs.</p>

      <p>We appreciate your interest in our company and encourage you to apply for future opportunities that align with your skills and experience.</p>

      <p>Best wishes in your job search!</p>

      <p>Sincerely,<br>The Hiring Team</p>
    `
  })
}
```

**Environment Variables**:
```bash
SENDGRID_API_KEY=<your-sendgrid-api-key>
SENDGRID_FROM_EMAIL=noreply@yourdomain.com
```

**Install SendGrid SDK**:
```bash
npm install @sendgrid/mail
```

---

### Phase 5: Google Sheets Integration

**Objective**: Sync qualified applicant data to Google Sheets hiring pipeline

**Sync Triggers**:
1. **Sheet Created** → When form is published (`POST /api/forms/[id]/publish`)
2. **Row Added** → Immediately after AI ranking (Top Match / Good Fit only)
3. **Row Updated** → When video is submitted and analyzed (adds Video Score)
4. **Not synced** → Average / Low Fit never appear in pipeline

#### 5.0 Create Sheet on Form Publish

**File**: `src/app/api/forms/[id]/publish/route.ts`

**Add to existing publish handler** (after slug creation):
```typescript
// After form is published, create Google Sheets pipeline
import { createPipelineSheet } from '@/lib/sheets/sync'

// ... existing publish logic ...

// NEW: Create empty pipeline sheet with headers
await createPipelineSheet(jobTitle)
```

#### 5.1 Google Sheets API Setup

**Prerequisites**:
1. Create Google Cloud Project
2. Enable Google Sheets API
3. Create Service Account
4. Download credentials JSON
5. Share target spreadsheet with service account email

**File**: `src/lib/sheets/sync.ts`

```typescript
import { google } from 'googleapis'
import { createAdminClient } from '@/lib/supabase/server'

// Initialize Google Sheets client
const getGoogleSheetsClient = () => {
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_KEY || '{}'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  })

  return google.sheets({ version: 'v4', auth })
}

// Called when form is published - creates empty sheet with headers
export async function createPipelineSheet(jobTitle: string) {
  const sheets = getGoogleSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_HIRING_PIPELINE_ID

  if (!spreadsheetId) {
    throw new Error('GOOGLE_SHEETS_HIRING_PIPELINE_ID not configured')
  }

  const sheetName = `Hiring Pipeline - ${jobTitle}`
  await ensureSheetExists(sheets, spreadsheetId, sheetName)
  console.log(`Pipeline sheet created: ${sheetName}`)
}

// Called after AI ranking (Top Match/Good Fit only) and after video submission
export async function syncToGoogleSheets(application: any) {
  const sheets = getGoogleSheetsClient()
  const spreadsheetId = process.env.GOOGLE_SHEETS_HIRING_PIPELINE_ID

  if (!spreadsheetId) {
    throw new Error('GOOGLE_SHEETS_HIRING_PIPELINE_ID not configured')
  }

  const supabase = createAdminClient()
  const jobTitle = application.form_schemas.job_requisitions.title

  // Determine sheet name (create if doesn't exist)
  const sheetName = `Hiring Pipeline - ${jobTitle}`
  await ensureSheetExists(sheets, spreadsheetId, sheetName)

  // Prepare row data
  const linkedinUrl = application.responses?.linkedin ||
                      application.responses?.linkedin_url ||
                      ''

  const rowData = [
    application.applicant_name,
    linkedinUrl,
    application.applicant_email,
    application.ai_score || '',
    application.video_score || '',
    application.ai_match_tier || 'Pending Review',  // Use existing tier field
    mapApplicationStatus(application.application_status),
    '' // HM Comments (empty for manual entry)
  ]

  try {
    if (application.sheets_row_id) {
      // Update existing row
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${sheetName}!A${application.sheets_row_id}:H${application.sheets_row_id}`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [rowData]
        }
      })
    } else {
      // Append new row
      const response = await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${sheetName}!A:H`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [rowData]
        }
      })

      // Extract row number from response
      const updatedRange = response.data.updates?.updatedRange || ''
      const rowMatch = updatedRange.match(/!A(\d+):H/)
      const rowId = rowMatch ? parseInt(rowMatch[1]) : null

      // Update application with row ID
      if (rowId) {
        await supabase
          .from('applications')
          .update({
            sheets_row_id: rowId,
            sheets_sync_status: 'synced'
          })
          .eq('id', application.id)
      }
    }

    // Mark sync as successful
    await supabase
      .from('applications')
      .update({ sheets_sync_status: 'synced' })
      .eq('id', application.id)

  } catch (error) {
    console.error('Sheets sync error:', error)

    // Mark sync as failed
    await supabase
      .from('applications')
      .update({ sheets_sync_status: 'failed' })
      .eq('id', application.id)

    throw error
  }
}

// Ensure sheet with header row exists
async function ensureSheetExists(
  sheets: any,
  spreadsheetId: string,
  sheetName: string
) {
  try {
    // Check if sheet exists
    const response = await sheets.spreadsheets.get({ spreadsheetId })
    const sheetExists = response.data.sheets?.some(
      (s: any) => s.properties.title === sheetName
    )

    if (!sheetExists) {
      // Create new sheet
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: sheetName
                }
              }
            }
          ]
        }
      })

      // Add header row
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${sheetName}!A1:H1`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[
            'Name',
            'LinkedIn',
            'Email',
            'AI Score',
            'Video Score',
            'Segment',
            'Status',
            'HM Comments'
          ]]
        }
      })

      // Format header row (bold, freeze)
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              repeatCell: {
                range: {
                  sheetId: await getSheetId(sheets, spreadsheetId, sheetName),
                  startRowIndex: 0,
                  endRowIndex: 1
                },
                cell: {
                  userEnteredFormat: {
                    textFormat: { bold: true },
                    backgroundColor: { red: 0.9, green: 0.9, blue: 0.9 }
                  }
                },
                fields: 'userEnteredFormat(textFormat,backgroundColor)'
              }
            },
            {
              updateSheetProperties: {
                properties: {
                  sheetId: await getSheetId(sheets, spreadsheetId, sheetName),
                  gridProperties: { frozenRowCount: 1 }
                },
                fields: 'gridProperties.frozenRowCount'
              }
            }
          ]
        }
      })
    }
  } catch (error) {
    console.error('Sheet creation error:', error)
    throw error
  }
}

// Helper to get sheet ID from name
async function getSheetId(
  sheets: any,
  spreadsheetId: string,
  sheetName: string
): Promise<number> {
  const response = await sheets.spreadsheets.get({ spreadsheetId })
  const sheet = response.data.sheets?.find(
    (s: any) => s.properties.title === sheetName
  )
  return sheet?.properties.sheetId || 0
}

// Map application status to human-readable status
function mapApplicationStatus(status: string): string {
  const statusMap: Record<string, string> = {
    'pending_review': 'Pending Review',
    'video_requested': 'Video Requested',
    'video_submitted': 'Video Submitted',
    'rejected': 'Rejected',
    'interview_scheduled': 'Interview Scheduled',
    'hired': 'Hired'
  }
  return statusMap[status] || status
}
```

**Environment Variables**:
```bash
GOOGLE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'
GOOGLE_SHEETS_HIRING_PIPELINE_ID=<spreadsheet-id>
```

---

### Phase 6: Video Submission Public Page

**Objective**: Create public page for video recording and submission (accessed via email link)

#### 6.1 Video Submission Page

**File**: `src/app/video-submit/[token]/page.tsx`

```typescript
'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { VideoRecorder } from '@/components/VideoRecorder'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function VideoSubmitPage() {
  const params = useParams()
  const router = useRouter()
  const [application, setApplication] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    fetchApplication()
  }, [params.token])

  const fetchApplication = async () => {
    try {
      const res = await fetch(`/api/video/verify-token/${params.token}`)
      if (!res.ok) throw new Error('Invalid or expired link')

      const data = await res.json()
      setApplication(data.application)

      // Check if video already submitted
      if (data.application.video_url) {
        setSubmitted(true)
      }
    } catch (error) {
      console.error('Fetch error:', error)
      alert('This link is invalid or has expired.')
    } finally {
      setLoading(false)
    }
  }

  const handleVideoRecorded = (blob: Blob) => {
    setVideoBlob(blob)
  }

  const handleSubmit = async () => {
    if (!videoBlob) return

    setSubmitting(true)

    try {
      // Upload video
      const formData = new FormData()
      formData.append('video', videoBlob)
      formData.append('applicationId', application.id)

      const uploadRes = await fetch('/api/video/upload', {
        method: 'POST',
        body: formData
      })

      if (!uploadRes.ok) throw new Error('Upload failed')

      const { videoUrl } = await uploadRes.json()

      // Submit video URL
      const submitRes = await fetch('/api/video/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: application.id,
          videoUrl
        })
      })

      if (!submitRes.ok) throw new Error('Submission failed')

      setSubmitted(true)

    } catch (error) {
      console.error('Submission error:', error)
      alert('Failed to submit video. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="container mx-auto p-8">Loading...</div>
  }

  if (submitted) {
    return (
      <div className="container mx-auto p-8 max-w-2xl">
        <Card className="p-8 text-center">
          <h1 className="text-3xl font-bold mb-4">Video Submitted!</h1>
          <p className="text-gray-600 mb-6">
            Thank you for submitting your video introduction. We're analyzing your response
            and will be in touch soon.
          </p>
          <p className="text-sm text-gray-500">
            You can close this window now.
          </p>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto p-8 max-w-3xl">
      <h1 className="text-3xl font-bold mb-2">Video Introduction</h1>
      <p className="text-gray-600 mb-8">
        Position: <strong>{application?.form_schemas?.job_requisitions?.title}</strong>
      </p>

      <Card className="p-6 mb-6">
        <h2 className="text-xl font-semibold mb-4">Instructions</h2>
        <ul className="list-disc list-inside space-y-2 text-gray-700">
          <li>Record a 2-3 minute video introduction</li>
          <li>Introduce yourself and your background</li>
          <li>Explain why you're interested in this position</li>
          <li>Share relevant experience or skills</li>
        </ul>
      </Card>

      {!videoBlob ? (
        <VideoRecorder
          onVideoRecorded={handleVideoRecorded}
          maxDuration={180}
          required
        />
      ) : (
        <div className="space-y-4">
          <Card className="p-6">
            <h3 className="font-semibold mb-4">Preview Your Video</h3>
            <video
              controls
              src={URL.createObjectURL(videoBlob)}
              className="w-full rounded"
            />
          </Card>

          <div className="flex gap-4">
            <Button
              onClick={() => setVideoBlob(null)}
              variant="outline"
              className="flex-1"
            >
              Re-record
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="flex-1"
            >
              {submitting ? 'Submitting...' : 'Submit Video'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
```

#### 6.2 Video Submission API Routes

**File**: `src/app/api/video/verify-token/[token]/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function GET(
  request: NextRequest,
  { params }: { params: { token: string } }
) {
  const supabase = createAdminClient()

  // Find application by video token
  const { data: application, error } = await supabase
    .from('applications')
    .select('*, form_schemas!inner(job_requisitions!inner(title))')
    .eq('video_token', params.token)
    .eq('application_status', 'video_requested')
    .single()

  if (error || !application) {
    return NextResponse.json(
      { error: 'Invalid or expired video link' },
      { status: 404 }
    )
  }

  // Check if link expired (48 hours)
  const sentAt = new Date(application.video_request_sent_at)
  const now = new Date()
  const hoursDiff = (now.getTime() - sentAt.getTime()) / (1000 * 60 * 60)

  if (hoursDiff > 48) {
    return NextResponse.json(
      { error: 'Video submission link has expired' },
      { status: 410 }
    )
  }

  return NextResponse.json({
    success: true,
    application
  })
}
```

**File**: `src/app/api/video/upload/route.ts`

```typescript
import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const videoFile = formData.get('video') as File
    const applicationId = formData.get('applicationId') as string

    if (!videoFile || !applicationId) {
      return NextResponse.json(
        { error: 'Missing video or application ID' },
        { status: 400 }
      )
    }

    // Validate file size (50MB limit)
    const maxSize = 50 * 1024 * 1024
    if (videoFile.size > maxSize) {
      return NextResponse.json(
        { error: 'Video file too large (max 50MB)' },
        { status: 413 }
      )
    }

    const supabase = createAdminClient()

    // Generate filename
    const timestamp = Date.now()
    const filename = `${applicationId}/${timestamp}_${crypto.randomUUID()}.webm`

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('application-videos')
      .upload(filename, videoFile, {
        contentType: videoFile.type,
        upsert: false
      })

    if (error) {
      console.error('Upload error:', error)
      return NextResponse.json(
        { error: 'Failed to upload video' },
        { status: 500 }
      )
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('application-videos')
      .getPublicUrl(data.path)

    return NextResponse.json({
      success: true,
      videoUrl: publicUrl
    })

  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
```

**File**: `src/app/api/video/submit/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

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
        signal: AbortSignal.timeout(60000)
      }
    )

    if (!analysisRes.ok) {
      throw new Error(`Analysis API returned ${analysisRes.status}`)
    }

    const analysisData = await analysisRes.json()

    // Update application with analysis
    await supabase
      .from('applications')
      .update({
        video_analysis: analysisData,
        video_score: analysisData.overall_score
      })
      .eq('id', applicationId)

    // Trigger sheets sync
    await supabase
      .from('scheduled_jobs')
      .insert({
        job_type: 'sheets_sync',
        application_id: applicationId,
        scheduled_at: new Date().toISOString(),
        status: 'pending'
      })

    console.log(`Video analysis completed for ${applicationId}`)

  } catch (error) {
    console.error('Video analysis error:', error)
  }
}
```

---

### Phase 7: Dashboard Enhancements

**Objective**: Update dashboard to display video analysis and Google Sheets sync status

#### 7.1 Dashboard Application List

**File**: `src/app/dashboard/page.tsx`

**Additions**:
```typescript
// Add columns to applications table
<TableHead>AI Score</TableHead>
<TableHead>Segment</TableHead>
<TableHead>Video Status</TableHead>
<TableHead>Sheets Sync</TableHead>

// In table rows
<TableCell>
  {app.ai_score ? (
    <Badge variant={
      app.ai_score >= 80 ? 'success' :
      app.ai_score >= 60 ? 'default' :
      'destructive'
    }>
      {app.ai_score}/100
    </Badge>
  ) : (
    <span className="text-gray-400">Pending</span>
  )}
</TableCell>

<TableCell>
  {app.segment && (
    <Badge variant={
      app.segment === 'Top Match' ? 'success' :
      app.segment === 'Good Fit' ? 'default' :
      'destructive'
    }>
      {app.segment}
    </Badge>
  )}
</TableCell>

<TableCell>
  {app.video_url ? (
    <div className="space-y-1">
      <Badge variant="success">Submitted</Badge>
      {app.video_score && (
        <div className="text-sm">Score: {app.video_score}/100</div>
      )}
    </div>
  ) : app.application_status === 'video_requested' ? (
    <Badge variant="warning">Requested</Badge>
  ) : (
    <span className="text-gray-400">N/A</span>
  )}
</TableCell>

<TableCell>
  <Badge variant={
    app.sheets_sync_status === 'synced' ? 'success' :
    app.sheets_sync_status === 'failed' ? 'destructive' :
    'default'
  }>
    {app.sheets_sync_status}
  </Badge>
</TableCell>
```

---

### Phase 8: Testing & Validation

**Objective**: End-to-end testing of complete workflow

#### 8.1 Testing Checklist

**Workflow Tests**:
- [ ] Application submission triggers background AI ranking
- [ ] AI ranking completes within 30 seconds
- [ ] Scheduled job created for 24-hour video request
- [ ] Cron job processes pending scheduled jobs every 15 minutes
- [ ] Video request email sent to Top Match/Good Fit only
- [ ] Rejection email sent to Not a Fit candidates
- [ ] Video submission page accessible via email link
- [ ] Video upload and analysis completes successfully
- [ ] Google Sheets sync creates new rows correctly
- [ ] Google Sheets updates existing rows on status changes

**Edge Cases**:
- [ ] Expired video submission link (>48 hours) shows error
- [ ] Duplicate video submission prevented
- [ ] Failed AI ranking marked as 'failed' status
- [ ] Failed video analysis doesn't block workflow
- [ ] Failed sheets sync retries on next cron run
- [ ] Missing LinkedIn field handled gracefully
- [ ] Salary data included in sheets if available

**Security**:
- [ ] Cron endpoint protected by CRON_SECRET
- [ ] Video tokens are unique and non-guessable
- [ ] Service account credentials secured
- [ ] RLS policies prevent unauthorized access

---

## Environment Variables Summary

```bash
# Existing
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OPENAI_API_KEY=
NEXT_PUBLIC_APP_URL=

# New for V2
CRON_SECRET=<random-secret>
SENDGRID_API_KEY=<sendgrid-api-key>
SENDGRID_FROM_EMAIL=noreply@yourdomain.com
GOOGLE_SERVICE_ACCOUNT_KEY='{"type":"service_account",...}'
GOOGLE_SHEETS_HIRING_PIPELINE_ID=<spreadsheet-id>
VIDEO_ANALYSIS_API_URL=https://video-talent-analyzer-576128889024.us-central1.run.app/analyze
```

---

## Migration Path

### From Existing System
1. Run database migration (Phase 1)
2. Update application submission API (Phase 2)
3. Deploy cron handler (Phase 3)
4. Configure email service (Phase 4)
5. Set up Google Sheets integration (Phase 5)
6. Create video submission pages (Phase 6)
7. Update dashboard (Phase 7)

### Rollout Strategy
- **Week 1**: Database + background ranking (no emails yet)
- **Week 2**: Enable email notifications (monitor delivery)
- **Week 3**: Enable Google Sheets sync (validate data)
- **Week 4**: Full production rollout

---

## Success Metrics

- **AI Ranking**: 95%+ applications ranked within 30 seconds
- **24-Hour Delay**: 99%+ video requests sent exactly 24 hours after submission
- **Email Delivery**: 98%+ email delivery rate
- **Video Completion**: 60%+ of requested candidates submit videos
- **Sheets Sync**: 99%+ sync success rate
- **End-to-End**: Complete workflow from application to sheets in <26 hours

---

## Future Enhancements

1. **Email Templates**: Rich HTML templates with company branding
2. **Video Reminders**: Send reminder email if video not submitted within 24 hours
3. **Analytics Dashboard**: Track conversion rates at each workflow stage
4. **Bulk Actions**: Manually trigger video requests or sheets sync from dashboard
5. **Webhooks**: Real-time notifications to Slack/Teams on key events
6. **Interview Scheduling**: Integrate calendar scheduling for top candidates
7. **Mobile App**: Native mobile app for video recording (better than web)
