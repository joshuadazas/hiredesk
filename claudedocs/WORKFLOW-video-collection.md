# Video Collection Implementation Workflow

## Feature Overview

**Goal**: Collect mandatory video interviews from job applicants during form submission and automatically analyze them using an AI video talent analyzer.

**User Story**: As a Hiring Manager, I want to collect video interviews and have them scored at the moment the applicant completes the signup form, so I can have form responses, video answers, and video evaluations available immediately.

**External Integration**: Video Talent Analyzer API
- Endpoint: `https://video-talent-analyzer-576128889024.us-central1.run.app/analyze`
- Input: Video media file URL
- Output: Evaluation data (scores, transcript, assessment)

---

## Implementation Phases

### Phase 1: Foundation - Database Schema & TypeScript Types

**Objective**: Extend data models to support video collection and analysis

#### 1.1 Database Schema Changes

**File**: `supabase-video-migration.sql`

```sql
-- Add video fields to applications table
ALTER TABLE applications
  ADD COLUMN video_url TEXT,
  ADD COLUMN video_analysis JSONB;

-- Update ranking_status to include video processing states
-- Existing values: 'pending' | 'processing' | 'completed' | 'failed'
-- New values: Add 'processing_video' state
COMMENT ON COLUMN applications.ranking_status IS
  'Application processing status: pending, processing, processing_video, completed, failed';

-- Create storage bucket for application videos (via Supabase dashboard)
-- Bucket name: application-videos
-- Public: true (for external API access)
-- File size limit: 50MB
-- Allowed MIME types: video/webm, video/mp4
```

**Migration Steps**:
1. Run migration in Supabase SQL editor
2. Verify columns added: `video_url`, `video_analysis`
3. Create storage bucket via Supabase dashboard
4. Configure bucket policies:
   - Allow public INSERT (applicants can upload)
   - Allow authenticated SELECT (internal users can view)

#### 1.2 TypeScript Type Updates

**File**: `src/types/database.ts`

Add to `FormField` type:
```typescript
export interface FormField {
  id: string
  type: 'text' | 'email' | 'tel' | 'textarea' | 'checkbox' | 'scale' | 'salary' | 'video'  // Add 'video'
  label: string
  required?: boolean
  maxLength?: number
  options?: string[]
  min?: number
  max?: number
  maxDuration?: number  // For video type: max recording duration in seconds
}
```

Add new video analysis interfaces:
```typescript
// Video Analysis Result (from external API)
export interface VideoAnalysisResult {
  communication_score: number          // 0-100
  professionalism_score: number        // 0-100
  confidence_score: number             // 0-100
  technical_competency: number         // 0-100
  overall_score: number                // 0-100
  transcript?: string                  // Video transcript if available
  overall_assessment: string           // Summary text
  strengths?: string[]                 // Identified strengths
  red_flags?: string[]                 // Concerns or issues
  processing_time_ms?: number          // Analysis duration
}
```

Update `applications` table types:
```typescript
applications: {
  Row: {
    // ... existing fields
    video_url: string | null
    video_analysis: Json | null  // VideoAnalysisResult when parsed
  }
  Insert: {
    // ... existing fields
    video_url?: string | null
    video_analysis?: Json | null
  }
  Update: {
    // ... existing fields
    video_url?: string | null
    video_analysis?: Json | null
  }
}
```

**Testing**:
- TypeScript compilation succeeds
- No type errors in existing code

---

### Phase 2: Infrastructure - Supabase Storage Configuration

**Objective**: Set up video file storage infrastructure

#### 2.1 Storage Bucket Setup

**Steps** (via Supabase Dashboard):
1. Navigate to Storage → Buckets
2. Create new bucket: `application-videos`
3. Configuration:
   - Public bucket: ✅ Yes (external API needs access)
   - File size limit: 50 MB
   - Allowed MIME types: `video/webm`, `video/mp4`

#### 2.2 Storage Policies

**File Path Structure**: `{form_schema_id}/{timestamp}_{application_id}.webm`

**RLS Policies**:
```sql
-- Policy 1: Allow public uploads (applicants)
CREATE POLICY "Public upload for applicants"
ON storage.objects FOR INSERT
TO public
WITH CHECK (bucket_id = 'application-videos');

-- Policy 2: Allow authenticated reads (internal users)
CREATE POLICY "Authenticated read for internal users"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'application-videos');

-- Policy 3: Allow service role full access (for cleanup/management)
CREATE POLICY "Service role full access"
ON storage.objects
TO service_role
USING (bucket_id = 'application-videos');
```

#### 2.3 CORS Configuration

Ensure Supabase Storage allows browser uploads:
- CORS should be configured in Supabase project settings
- Allow origins: Your Next.js app domain (development + production)

**Environment Variables**:
```bash
# Add to .env.local
VIDEO_ANALYSIS_API_URL=https://video-talent-analyzer-576128889024.us-central1.run.app/analyze
VIDEO_ANALYSIS_API_KEY=<if_required>  # Confirm if API requires authentication
VIDEO_MAX_DURATION_SECONDS=180  # 3 minutes default
VIDEO_MAX_SIZE_MB=50
```

---

### Phase 3: Frontend - Video Recording Component

**Objective**: Build browser-based video recording with MediaRecorder API

#### 3.1 Video Recorder Component

**File**: `src/components/VideoRecorder.tsx`

**Features**:
- Webcam/microphone access with permission handling
- Recording controls: Start, Stop, Preview, Re-record
- Countdown timer during recording
- Max duration enforcement (3 minutes default)
- Preview recorded video before submission
- Browser compatibility check

**Component API**:
```typescript
interface VideoRecorderProps {
  onVideoRecorded: (videoBlob: Blob) => void
  maxDuration?: number  // seconds, default 180
  required?: boolean
}

export function VideoRecorder({
  onVideoRecorded,
  maxDuration = 180,
  required = false
}: VideoRecorderProps) {
  // Implementation
}
```

**Key Implementation Details**:
1. **Browser Compatibility**:
   ```typescript
   const isSupported = () => {
     return !!(navigator.mediaDevices &&
               navigator.mediaDevices.getUserMedia &&
               window.MediaRecorder)
   }
   ```

2. **MediaRecorder Setup**:
   ```typescript
   const startRecording = async () => {
     const stream = await navigator.mediaDevices.getUserMedia({
       video: { width: 1280, height: 720 },
       audio: true
     })

     const recorder = new MediaRecorder(stream, {
       mimeType: 'video/webm;codecs=vp8,opus'
     })

     // Handle data available, stop events
   }
   ```

3. **States**:
   - `idle`: No recording, show start button
   - `recording`: Active recording with timer
   - `recorded`: Preview available, show re-record/confirm
   - `uploading`: Uploading to storage

4. **UI Components** (shadcn/ui):
   - `Button` for controls
   - `Progress` for recording timer
   - `Alert` for errors/permissions
   - `Card` for video preview

**Error Handling**:
- Browser doesn't support MediaRecorder → Show fallback message
- User denies camera/mic permissions → Clear error + instructions
- Recording exceeds max duration → Auto-stop with notification
- File size exceeds limit → Warning before upload

---

### Phase 4: Backend - Video Upload API

**Objective**: Handle video upload to Supabase Storage

#### 4.1 Upload API Route

**File**: `src/app/api/upload-video/route.ts`

```typescript
import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const videoFile = formData.get('video') as File
    const formSchemaId = formData.get('formSchemaId') as string

    if (!videoFile || !formSchemaId) {
      return NextResponse.json(
        { error: 'Missing video file or form schema ID' },
        { status: 400 }
      )
    }

    // Validate file size
    const maxSize = parseInt(process.env.VIDEO_MAX_SIZE_MB || '50') * 1024 * 1024
    if (videoFile.size > maxSize) {
      return NextResponse.json(
        { error: `File size exceeds ${process.env.VIDEO_MAX_SIZE_MB}MB limit` },
        { status: 413 }
      )
    }

    // Generate unique filename
    const timestamp = Date.now()
    const filename = `${formSchemaId}/${timestamp}_${crypto.randomUUID()}.webm`

    // Upload to Supabase Storage
    const supabase = createClient()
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
      videoUrl: publicUrl,
      filename: data.path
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

**Response Format**:
```typescript
{
  success: true,
  videoUrl: "https://[project].supabase.co/storage/v1/object/public/application-videos/[path]",
  filename: "form-123/1234567890_uuid.webm"
}
```

---

### Phase 5: Backend - Video Analysis API Integration

**Objective**: Call external AI analysis API and store results

#### 5.1 Video Analysis API Route

**File**: `src/app/api/analyze-video/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { VideoAnalysisResult } from '@/types/database'

export async function POST(request: NextRequest) {
  try {
    const { videoUrl } = await request.json()

    if (!videoUrl) {
      return NextResponse.json(
        { error: 'Missing video URL' },
        { status: 400 }
      )
    }

    // Call external video analysis API
    const analysisApiUrl = process.env.VIDEO_ANALYSIS_API_URL
    if (!analysisApiUrl) {
      throw new Error('VIDEO_ANALYSIS_API_URL not configured')
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000) // 60s timeout

    try {
      const response = await fetch(analysisApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Add API key if required
          ...(process.env.VIDEO_ANALYSIS_API_KEY && {
            'Authorization': `Bearer ${process.env.VIDEO_ANALYSIS_API_KEY}`
          })
        },
        body: JSON.stringify({ video_url: videoUrl }),
        signal: controller.signal
      })

      clearTimeout(timeout)

      if (!response.ok) {
        throw new Error(`Analysis API returned ${response.status}`)
      }

      const analysisData: VideoAnalysisResult = await response.json()

      // Validate response structure
      if (typeof analysisData.overall_score !== 'number') {
        throw new Error('Invalid analysis response format')
      }

      return NextResponse.json({
        success: true,
        analysis: analysisData
      })

    } catch (fetchError) {
      clearTimeout(timeout)

      if (fetchError instanceof Error && fetchError.name === 'AbortError') {
        return NextResponse.json(
          { error: 'Video analysis timeout (60s)' },
          { status: 504 }
        )
      }

      throw fetchError
    }

  } catch (error) {
    console.error('Analysis error:', error)
    return NextResponse.json(
      {
        error: 'Failed to analyze video',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
}
```

**Error Handling**:
- Timeout after 60 seconds
- Retry logic (optional): Retry once if analysis fails
- Fallback: If analysis fails, store application without video_analysis

---

### Phase 6: Frontend - Form Integration

**Objective**: Integrate video recording into application submission flow

#### 6.1 Multi-Step Form Flow

**File**: `src/app/apply/[slug]/page.tsx`

**Updated Flow**:
```
Step 1: Form Fields (existing)
   ↓
Step 2: Video Recording (new)
   ↓
Step 3: Review & Submit
   ↓
Step 4: Processing (upload + analysis)
   ↓
Step 5: Success
```

**Implementation**:
```typescript
'use client'

import { VideoRecorder } from '@/components/VideoRecorder'
import { useState } from 'react'

export default function ApplyPage({ params }: { params: { slug: string } }) {
  const [step, setStep] = useState<'form' | 'video' | 'review' | 'submitting' | 'success'>('form')
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)

  // Handle form submission (existing)
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    // Validate all fields
    setStep('video')  // Proceed to video recording
  }

  // Handle video recording completion
  const handleVideoRecorded = async (blob: Blob) => {
    setVideoBlob(blob)
    setStep('review')
  }

  // Handle final submission
  const handleFinalSubmit = async () => {
    setStep('submitting')

    try {
      // Step 1: Upload video
      const formData = new FormData()
      formData.append('video', videoBlob!)
      formData.append('formSchemaId', form.id)

      const uploadRes = await fetch('/api/upload-video', {
        method: 'POST',
        body: formData
      })

      const { videoUrl: uploadedUrl } = await uploadRes.json()
      setVideoUrl(uploadedUrl)

      // Step 2: Submit application with video URL
      const appRes = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form_schema_id: form.id,
          applicant_email: responses.email,
          applicant_name: responses.name,
          responses: responses,
          video_url: uploadedUrl
        })
      })

      if (!appRes.ok) throw new Error('Submission failed')

      setStep('success')

    } catch (error) {
      console.error('Submission error:', error)
      alert('Failed to submit application. Please try again.')
      setStep('review')
    }
  }

  return (
    <div>
      {step === 'form' && (
        <form onSubmit={handleFormSubmit}>
          {/* Existing form fields */}
          <Button type="submit">Continue to Video Recording</Button>
        </form>
      )}

      {step === 'video' && (
        <div>
          <h2>Record Your Introduction</h2>
          <p>Please record a 2-3 minute video introducing yourself.</p>
          <VideoRecorder
            onVideoRecorded={handleVideoRecorded}
            maxDuration={180}
            required
          />
        </div>
      )}

      {step === 'review' && (
        <div>
          <h2>Review Your Application</h2>
          {/* Show form responses summary */}
          {/* Show video preview */}
          <Button onClick={handleFinalSubmit}>Submit Application</Button>
          <Button onClick={() => setStep('video')}>Re-record Video</Button>
        </div>
      )}

      {step === 'submitting' && (
        <div>
          <p>Uploading video and submitting application...</p>
          {/* Progress indicator */}
        </div>
      )}

      {step === 'success' && (
        <div>
          <h2>Application Submitted!</h2>
          <p>Your video is being analyzed. We'll review your application soon.</p>
        </div>
      )}
    </div>
  )
}
```

---

### Phase 7: Backend - Application Submission with Video

**Objective**: Update application submission to handle video and trigger analysis

#### 7.1 Update Application Submission API

**File**: `src/app/api/applications/route.ts`

**Modifications**:
```typescript
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      form_schema_id,
      applicant_email,
      applicant_name,
      responses,
      video_url  // NEW: Video URL from upload
    } = body

    // Validation (existing + video_url)
    if (!video_url) {
      return NextResponse.json(
        { error: 'Video recording is required' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()

    // Insert application with video URL
    const { data: application, error } = await supabase
      .from('applications')
      .insert({
        form_schema_id,
        applicant_email,
        applicant_name,
        responses,
        video_url,
        ranking_status: 'processing_video'  // Set status for video processing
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

    // Trigger video analysis asynchronously (don't block response)
    // Option 1: Background job (recommended for production)
    // Option 2: Fire-and-forget API call (simpler for MVP)

    analyzeVideoAsync(application.id, video_url).catch(err => {
      console.error('Video analysis failed:', err)
      // Update application status to 'failed'
    })

    return NextResponse.json({
      success: true,
      application_id: application.id,
      message: 'Application submitted successfully. Video analysis in progress.'
    })

  } catch (error) {
    console.error('Submission error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// Async video analysis function
async function analyzeVideoAsync(applicationId: string, videoUrl: string) {
  try {
    // Call analysis API
    const analysisRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/analyze-video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoUrl })
    })

    if (!analysisRes.ok) {
      throw new Error('Analysis API failed')
    }

    const { analysis } = await analysisRes.json()

    // Update application with analysis results
    const supabase = createAdminClient()
    await supabase
      .from('applications')
      .update({
        video_analysis: analysis,
        ranking_status: 'completed'
      })
      .eq('id', applicationId)

    console.log(`Video analysis completed for application ${applicationId}`)

  } catch (error) {
    console.error('Async video analysis error:', error)

    // Mark analysis as failed
    const supabase = createAdminClient()
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId)
  }
}
```

---

### Phase 8: Frontend - Dashboard Integration

**Objective**: Display video analysis in applications dashboard

#### 8.1 Update Applications List

**File**: `src/app/dashboard/page.tsx`

**Additions**:
1. **Video Analysis Display**:
   ```typescript
   {application.video_analysis && (
     <div className="mt-2">
       <h4>Video Analysis</h4>
       <div className="grid grid-cols-2 gap-2">
         <div>Communication: {analysis.communication_score}/100</div>
         <div>Professionalism: {analysis.professionalism_score}/100</div>
         <div>Confidence: {analysis.confidence_score}/100</div>
         <div>Overall: {analysis.overall_score}/100</div>
       </div>
       <p className="text-sm">{analysis.overall_assessment}</p>
     </div>
   )}
   ```

2. **Video Player**:
   ```typescript
   {application.video_url && (
     <video controls width="400">
       <source src={application.video_url} type="video/webm" />
     </video>
   )}
   ```

3. **Status Badge**:
   ```typescript
   <Badge variant={
     application.ranking_status === 'processing_video' ? 'warning' :
     application.ranking_status === 'completed' ? 'success' :
     'default'
   }>
     {application.ranking_status}
   </Badge>
   ```

---

### Phase 9: Error Handling & Edge Cases

**Objective**: Comprehensive error handling and edge case management

#### 9.1 Browser Compatibility

**Implementation**:
```typescript
// In VideoRecorder component
useEffect(() => {
  if (!isMediaRecorderSupported()) {
    setError('Your browser does not support video recording. Please use Chrome, Firefox, or Safari.')
  }
}, [])
```

#### 9.2 Permission Handling

**States**:
- `permission-denied`: Show clear instructions to enable camera/mic
- `permission-prompt`: Show "Allow camera access" message
- `permission-granted`: Proceed with recording

#### 9.3 Upload Failure Retry

**Implementation**:
```typescript
const uploadWithRetry = async (blob: Blob, maxRetries = 3) => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await uploadVideo(blob)
    } catch (error) {
      if (i === maxRetries - 1) throw error
      await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)))
    }
  }
}
```

#### 9.4 Analysis Failure Fallback

**Strategy**:
- If analysis fails, application is still submitted
- ranking_status = 'failed' indicates manual review needed
- Admin dashboard shows "Analysis Failed - Manual Review Required" badge

---

### Phase 10: Testing & Documentation

**Objective**: Validate implementation and update documentation

#### 10.1 Testing Checklist

**Browser Testing**:
- [ ] Chrome (latest): Record, upload, submit
- [ ] Firefox (latest): Record, upload, submit
- [ ] Safari (latest): Record, upload, submit
- [ ] Mobile Chrome: Test compatibility (may not support)
- [ ] Mobile Safari: Test compatibility (may not support)

**Functional Testing**:
- [ ] Video recording works with 3-minute limit
- [ ] Auto-stop when max duration reached
- [ ] Preview shows recorded video correctly
- [ ] Re-record functionality works
- [ ] Upload shows progress indicator
- [ ] Large files (45-50MB) upload successfully
- [ ] Video analysis completes and stores results
- [ ] Dashboard displays video player and analysis scores

**Error Testing**:
- [ ] User denies camera permission → Clear error message
- [ ] File size exceeds 50MB → Validation error
- [ ] Upload API fails → Retry mechanism works
- [ ] Analysis API timeout → Graceful fallback
- [ ] No internet during upload → Error handling

#### 10.2 Documentation Updates

**File**: `CLAUDE.md`

Add section:
```markdown
## Video Collection Feature

### Overview
Application forms can include mandatory video recording for candidate interviews.

### Form Schema
Add a video field to the form schema:
```json
{
  "id": "field_video_intro",
  "type": "video",
  "label": "Video Introduction",
  "required": true,
  "maxDuration": 180
}
```

### Storage
- Videos stored in Supabase Storage bucket: `application-videos`
- Path: `{form_schema_id}/{timestamp}_{application_id}.webm`
- Max file size: 50MB
- Formats: webm (preferred), mp4

### Analysis
Videos are automatically analyzed using AI:
- Communication score
- Professionalism score
- Confidence score
- Technical competency
- Overall assessment

Analysis results stored in `applications.video_analysis` JSONB column.

### Browser Support
- Chrome 60+
- Firefox 54+
- Safari 14+
- Mobile browsers: Limited support
```

---

## Implementation Checklist

### Phase 1: Foundation ✓
- [ ] Create `supabase-video-migration.sql`
- [ ] Run database migration
- [ ] Update `FormField` type in `database.ts`
- [ ] Add `VideoAnalysisResult` interface
- [ ] Update `applications` table types
- [ ] Verify TypeScript compilation

### Phase 2: Infrastructure ✓
- [ ] Create `application-videos` bucket in Supabase
- [ ] Configure bucket policies (public upload, authenticated read)
- [ ] Set file size limit (50MB)
- [ ] Add environment variables (VIDEO_ANALYSIS_API_URL, etc.)
- [ ] Test bucket upload with dummy file

### Phase 3: Frontend - Video Recorder ✓
- [ ] Create `src/components/VideoRecorder.tsx`
- [ ] Implement MediaRecorder API integration
- [ ] Add recording controls (start, stop, preview, re-record)
- [ ] Implement countdown timer
- [ ] Add max duration enforcement
- [ ] Browser compatibility check
- [ ] Permission error handling
- [ ] Test across browsers

### Phase 4: Backend - Upload API ✓
- [ ] Create `src/app/api/upload-video/route.ts`
- [ ] Implement video upload to Supabase Storage
- [ ] Add file size validation
- [ ] Generate unique filenames
- [ ] Return public URL
- [ ] Error handling
- [ ] Test with different file sizes

### Phase 5: Backend - Analysis API ✓
- [ ] Create `src/app/api/analyze-video/route.ts`
- [ ] Integrate external video analysis endpoint
- [ ] Implement 60s timeout
- [ ] Parse and validate analysis response
- [ ] Error handling and retry logic
- [ ] Test with sample video

### Phase 6: Frontend - Form Integration ✓
- [ ] Update `src/app/apply/[slug]/page.tsx`
- [ ] Add multi-step form flow (Fields → Video → Review)
- [ ] Integrate VideoRecorder component
- [ ] Implement review step with video preview
- [ ] Add loading states
- [ ] Client-side validation for required video
- [ ] Test complete user journey

### Phase 7: Backend - Application Submission ✓
- [ ] Update `src/app/api/applications/route.ts`
- [ ] Accept `video_url` in request
- [ ] Set `ranking_status` to 'processing_video'
- [ ] Implement async video analysis function
- [ ] Update application with analysis results
- [ ] Error handling for analysis failures
- [ ] Test submission with video

### Phase 8: Dashboard Integration ✓
- [ ] Update `src/app/dashboard/page.tsx`
- [ ] Add video player component
- [ ] Display video analysis scores
- [ ] Show processing status badge
- [ ] Add filter/sort by video metrics
- [ ] Test admin view

### Phase 9: Error Handling ✓
- [ ] Browser compatibility fallback
- [ ] Permission denied error messages
- [ ] Upload retry mechanism
- [ ] Analysis timeout handling
- [ ] File size warning
- [ ] Manual review fallback for failed analysis

### Phase 10: Testing & Docs ✓
- [ ] Cross-browser testing (Chrome, Firefox, Safari)
- [ ] Mobile browser compatibility check
- [ ] End-to-end user flow testing
- [ ] Error scenario testing
- [ ] Update CLAUDE.md with video feature docs
- [ ] Add user-facing instructions for applicants

---

## Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| Video analysis API slow/fails | Applications not scored | Async processing with status tracking; manual review fallback |
| Large video files fail to upload | User frustration | Browser-side compression; clear file size limits; retry mechanism |
| Browser incompatibility | Some users can't apply | Feature detection; clear error messages; suggest compatible browsers |
| User abandons during recording | Incomplete applications | Save form state; allow retry; clear instructions |
| Storage costs escalate | Budget impact | Retention policy (30 days); compress videos; monitor usage |

---

## Success Metrics

- **Technical**:
  - Video upload success rate > 95%
  - Analysis completion rate > 90%
  - Average upload time < 30 seconds
  - Browser compatibility: Chrome, Firefox, Safari latest versions

- **User Experience**:
  - Application completion rate (with video) > 80%
  - User reports browser compatibility issues < 5%
  - Average time to record video < 5 minutes

- **Business Value**:
  - Hiring managers receive video + analysis for all applications
  - Video analysis scores available within 2 minutes of submission
  - Manual review required for < 10% of applications (analysis failures)

---

## Future Enhancements

1. **Video Question Prompts**: Display specific questions for applicants to answer
2. **Multiple Videos**: Allow multiple video responses for different questions
3. **Mobile App**: Native mobile app for better mobile recording experience
4. **Live Interview**: Option for scheduled live video interviews vs pre-recorded
5. **Analysis Webhooks**: Webhook notifications when analysis completes
6. **Video Transcription**: Searchable transcripts of all video responses
7. **Custom Branding**: Branded video recording interface matching company
8. **Analytics Dashboard**: Aggregate video analysis metrics across all applications
