'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'

interface VideoRecorderProps {
  onRecordingComplete: (blob: Blob) => void
  maxDuration?: number
  onError: (message: string) => void
}

export default function VideoRecorder({
  onRecordingComplete,
  maxDuration = 180,
  onError,
}: VideoRecorderProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const [status, setStatus] = useState<'idle' | 'requesting' | 'ready' | 'recording' | 'stopped'>('idle')
  const [elapsed, setElapsed] = useState(0)

  const stopStream = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [])

  useEffect(() => {
    return () => {
      stopStream()
    }
  }, [stopStream])

  const requestCamera = async () => {
    setStatus('requesting')
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError('Your browser does not support camera recording.')
        return
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
      setStatus('ready')
    } catch (err) {
      const message = err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Camera permission was denied.'
        : 'Could not access your camera or microphone.'
      onError(message)
    }
  }

  const startRecording = () => {
    if (!streamRef.current) return

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : ''

    if (!mimeType) {
      onError('Your browser does not support video recording.')
      return
    }

    chunksRef.current = []
    const recorder = new MediaRecorder(streamRef.current, { mimeType })
    mediaRecorderRef.current = recorder

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data)
    }

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType })
      stopStream()
      setStatus('stopped')
      onRecordingComplete(blob)
    }

    recorder.start(1000)
    setElapsed(0)
    setStatus('recording')

    timerRef.current = setInterval(() => {
      setElapsed(prev => {
        const next = prev + 1
        if (next >= maxDuration) {
          recorder.stop()
        }
        return next
      })
    }, 1000)
  }

  const stopRecording = () => {
    mediaRecorderRef.current?.stop()
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  const remaining = maxDuration - elapsed

  return (
    <div className="space-y-4">
      {/* Live preview */}
      {(status === 'ready' || status === 'recording') && (
        <div className="relative rounded-lg overflow-hidden bg-black aspect-video">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          {status === 'recording' && (
            <div className="absolute top-3 right-3 flex items-center gap-2 bg-black/70 text-white text-sm px-3 py-1.5 rounded-full">
              <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
              <span className="font-mono">{formatTime(elapsed)}</span>
              <span className="text-gray-400">/ {formatTime(maxDuration)}</span>
            </div>
          )}
          {status === 'recording' && remaining <= 30 && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-yellow-500/90 text-black text-xs font-medium px-3 py-1 rounded-full">
              {remaining}s remaining
            </div>
          )}
        </div>
      )}

      {/* Controls */}
      {status === 'idle' && (
        <Button onClick={requestCamera} className="w-full bg-purple-600 hover:bg-purple-700">
          Enable Camera
        </Button>
      )}

      {status === 'requesting' && (
        <p className="text-sm text-gray-500 text-center">Requesting camera access...</p>
      )}

      {status === 'ready' && (
        <Button onClick={startRecording} className="w-full bg-red-600 hover:bg-red-700">
          Start Recording
        </Button>
      )}

      {status === 'recording' && (
        <Button onClick={stopRecording} variant="outline" className="w-full border-red-300 text-red-600 hover:bg-red-50">
          Stop Recording
        </Button>
      )}
    </div>
  )
}
