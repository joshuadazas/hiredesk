'use client'

import { useState, useEffect, useRef, use } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Loader2, CheckCircle, AlertCircle, RotateCcw } from 'lucide-react'

const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50MB
const ACCEPTED_TYPES = '.mp4,.webm,.mov,.avi'
const ACCEPTED_MIME = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo']

type PageState =
  | 'loading'
  | 'error'
  | 'upload'
  | 'preview'
  | 'submitting'
  | 'submitted'

interface TokenData {
  applicant_name: string
  job_title: string
  application_id: string
}

export default function VideoSubmissionPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)

  const [state, setState] = useState<PageState>('loading')
  const [tokenData, setTokenData] = useState<TokenData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)

  // Verify token on mount
  useEffect(() => {
    async function verifyToken() {
      try {
        const res = await fetch(`/api/video/verify-token/${token}`)
        const data = await res.json()

        if (!res.ok || data.error) {
          setError(data.error || 'Invalid or expired link')
          setState('error')
          return
        }

        setTokenData({
          applicant_name: data.applicant_name,
          job_title: data.job_title,
          application_id: data.application_id,
        })
        setState('upload')
      } catch {
        setError('Failed to verify your link. Please try again.')
        setState('error')
      }
    }

    verifyToken()
  }, [token])

  // Clean up object URLs
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl)
    }
  }, [videoUrl])

  const setPreviewVideo = (blob: Blob) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    const url = URL.createObjectURL(blob)
    setVideoBlob(blob)
    setVideoUrl(url)
    setState('preview')
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!ACCEPTED_MIME.includes(file.type)) {
      setError('Unsupported file format. Please use MP4, WebM, MOV, or AVI.')
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setError(`File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Maximum size is 50MB.`)
      return
    }

    setError(null)
    setPreviewVideo(file)
  }

  const handleSubmit = async () => {
    if (!videoBlob || !tokenData) return

    setState('submitting')
    setError(null)
    setUploadProgress('Getting upload URL...')

    try {
      // Step 1: Get signed upload URL
      const uploadRes = await fetch('/api/video/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ application_id: tokenData.application_id }),
      })

      const uploadData = await uploadRes.json()
      if (!uploadRes.ok || uploadData.error) {
        throw new Error(uploadData.error || 'Failed to get upload URL')
      }

      // Step 2: Upload video binary to signed URL
      setUploadProgress('Uploading video...')
      const putRes = await fetch(uploadData.signed_url, {
        method: 'PUT',
        headers: {
          'x-upsert': 'true',
        },
        body: videoBlob,
      })

      if (!putRes.ok) {
        throw new Error('Failed to upload video file')
      }

      // Step 3: Submit (update DB status)
      setUploadProgress('Finalizing...')
      const submitRes = await fetch('/api/video/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          application_id: tokenData.application_id,
          storage_path: uploadData.storage_path,
        }),
      })

      const submitData = await submitRes.json()
      if (!submitRes.ok || submitData.error) {
        throw new Error(submitData.error || 'Failed to submit video')
      }

      setState('submitted')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setState('preview')
    } finally {
      setUploadProgress(null)
    }
  }

  const resetToUpload = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    setVideoBlob(null)
    setVideoUrl(null)
    setError(null)
    setState('upload')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Loading ──
  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    )
  }

  // ── Token error ──
  if (state === 'error') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold mb-2">Unable to Load</h2>
            <p className="text-gray-600">{error}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ── Submitted ──
  if (state === 'submitted') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h2 className="text-2xl font-semibold mb-2">Video Submitted!</h2>
            <p className="text-gray-600 mb-4">
              Thank you, {tokenData?.applicant_name}. Your video for the{' '}
              <span className="font-medium">{tokenData?.job_title}</span> position has been received.
            </p>
            <p className="text-sm text-gray-500">
              We review applications weekly. Expect to hear back within 5-7 days.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ── Submitting ──
  if (state === 'submitting') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-600 to-indigo-700 flex items-center justify-center p-4">
        <Card className="max-w-sm w-full">
          <CardContent className="pt-6 text-center">
            <Loader2 className="w-10 h-10 text-purple-600 animate-spin mx-auto mb-4" />
            <h2 className="text-lg font-semibold mb-1">Submitting Your Video</h2>
            <p className="text-sm text-gray-500">{uploadProgress || 'Please wait...'}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ── Main content (upload / preview) ──
  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-600 to-indigo-700 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Header */}
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">Video Submission</CardTitle>
            <CardDescription>
              {tokenData?.applicant_name} &middot; {tokenData?.job_title}
            </CardDescription>
          </CardHeader>
        </Card>

        {/* Error banner */}
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Upload */}
        {state === 'upload' && (
          <Card>
            <CardContent className="pt-6 space-y-6">
              <div className="space-y-3">
                <h3 className="font-medium text-gray-900">Instructions</h3>
                <ul className="text-sm text-gray-600 space-y-1.5 list-disc pl-5">
                  <li>Record a 2–3 minute video introduction on your device, then upload it here</li>
                  <li><strong>The video must be in English</strong></li>
                  <li>Find a quiet, well-lit space and center your face in the frame</li>
                  <li>Speak clearly and at a natural pace</li>
                  <li>Make sure the video is ready before uploading — you can preview it before submitting</li>
                </ul>
              </div>

              <div className="space-y-3">
                <h3 className="font-medium text-gray-900">Video requirements</h3>
                <div className="text-sm text-gray-600 space-y-1 bg-gray-50 rounded-lg p-4 border border-gray-200">
                  <p><span className="font-medium">Format:</span> MP4 (recommended), WebM, MOV, or AVI</p>
                  <p><span className="font-medium">Maximum file size:</span> 50MB</p>
                  <p><span className="font-medium">Length:</span> 2–3 minutes</p>
                  <p className="text-xs text-gray-400 pt-1">MP4 (H.264) offers the best compatibility across devices.</p>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                onChange={handleFileSelect}
                className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100 cursor-pointer"
              />
            </CardContent>
          </Card>
        )}

        {/* Preview */}
        {state === 'preview' && videoUrl && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <h3 className="font-medium text-gray-900">Preview your video</h3>

              <div className="rounded-lg overflow-hidden bg-black aspect-video">
                <video
                  ref={previewRef}
                  src={videoUrl}
                  controls
                  playsInline
                  className="w-full h-full"
                />
              </div>

              {videoBlob && (
                <p className="text-xs text-gray-500 text-center">
                  Size: {(videoBlob.size / 1024 / 1024).toFixed(1)}MB
                </p>
              )}

              <div className="flex gap-3">
                <Button variant="outline" onClick={resetToUpload} className="flex-1">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Choose a different file
                </Button>
                <Button onClick={handleSubmit} className="flex-1 bg-purple-600 hover:bg-purple-700">
                  Submit Video
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
