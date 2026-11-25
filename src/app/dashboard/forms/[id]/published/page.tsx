'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { StepIndicator } from '@/components/ui/step-indicator'
import {
  Check,
  Copy,
  ExternalLink,
  Link as LinkIcon,
  Loader2,
} from 'lucide-react'

const WIZARD_STEPS = [
  { label: 'Create', status: 'completed' as const },
  { label: 'Review', status: 'completed' as const },
  { label: 'Publish', status: 'active' as const },
]

export default function FormPublishedPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const router = useRouter()
  const [slug, setSlug] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    async function fetchForm() {
      try {
        const res = await fetch(`/api/forms/${id}`)
        if (!res.ok) {
          router.push('/dashboard')
          return
        }
        const data = await res.json()
        setSlug(data.form?.slug || null)
      } catch {
        router.push('/dashboard')
      } finally {
        setLoading(false)
      }
    }

    fetchForm()
  }, [id, router])

  const publicUrl = slug
    ? `${window.location.origin}/apply/${slug}`
    : ''

  async function handleCopy() {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback for older browsers
      const input = document.querySelector<HTMLInputElement>('#share-url')
      if (input) {
        input.select()
        document.execCommand('copy')
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Step Indicator */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
        <StepIndicator steps={WIZARD_STEPS} />
      </div>

      {/* Success Card */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-200 px-8 py-16 text-center">
        {/* Animated green checkmark */}
        <div className="mx-auto mb-6 relative w-20 h-20">
          <div className="absolute inset-0 bg-green-100 rounded-full animate-ping opacity-75" />
          <div className="relative w-20 h-20 bg-green-500 rounded-full flex items-center justify-center shadow-lg">
            <Check className="w-10 h-10 text-white" strokeWidth={3} />
          </div>
        </div>

        <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
          Your form has been published!
        </h1>
        <p className="text-lg text-gray-500 mb-10">
          Candidates can now apply. Share the link below to get started.
        </p>

        {/* Shareable Link */}
        <div className="max-w-xl mx-auto mb-10">
          <label className="block text-left text-sm font-medium text-gray-700 mb-2 ml-1">
            Shareable Link
          </label>
          <div className="flex shadow-sm rounded-lg overflow-hidden border border-gray-200 focus-within:ring-2 focus-within:ring-[#291960] focus-within:border-[#291960] transition-all">
            <div className="bg-gray-50 px-4 py-3 flex items-center border-r border-gray-200">
              <LinkIcon className="w-5 h-5 text-gray-400" />
            </div>
            <input
              id="share-url"
              type="text"
              readOnly
              value={publicUrl}
              className="flex-1 block w-full border-none px-4 py-3 bg-white text-gray-600 focus:ring-0 sm:text-sm"
            />
            <button
              onClick={handleCopy}
              className="bg-white hover:bg-gray-50 border-l border-gray-200 px-4 py-2 flex items-center gap-2 text-[#291960] font-medium transition-colors group"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-green-500" />
                  <span className="hidden sm:inline text-green-600">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 group-hover:scale-110 transition-transform" />
                  <span className="hidden sm:inline">Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
          <Button
            onClick={() => router.push('/dashboard')}
            className="bg-[#291960] hover:bg-[#1a1040] text-white px-6 py-3 h-auto min-w-[140px]"
          >
            Close
          </Button>
          {slug && (
            <Link
              href={`/apply/${slug}`}
              target="_blank"
              className="group flex items-center gap-2 text-gray-600 hover:text-[#291960] font-medium transition-colors px-4 py-2 rounded-lg hover:bg-gray-50"
            >
              View Application Form
              <ExternalLink className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
