'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import {
  Loader2,
  ArrowLeft,
  Briefcase,
  CalendarDays,
  DollarSign,
  ExternalLink,
  Users,
  Save,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'

interface FormSchemaInfo {
  id: string
  slug: string
  is_published: boolean
  job_title: string
}

interface RequisitionDetail {
  id: string
  user_id: string
  created_at: string
  title: string
  department: string
  hiring_manager: string
  jd_text: string | null
  status: string
  salary_min: number
  salary_max: number
  booking_link: string | null
  form_schemas: FormSchemaInfo[]
}

export default function RequisitionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [requisition, setRequisition] = useState<RequisitionDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [salaryMin, setSalaryMin] = useState('')
  const [salaryMax, setSalaryMax] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [bookingLink, setBookingLink] = useState('')
  const [savingLink, setSavingLink] = useState(false)
  const [linkMessage, setLinkMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [closing, setClosing] = useState(false)
  const [closeConfirm, setCloseConfirm] = useState<{ pendingCount: number } | null>(null)

  useEffect(() => {
    async function fetchRequisition() {
      try {
        const res = await fetch(`/api/requisitions/${id}`)
        if (!res.ok) {
          const data = await res.json()
          throw new Error(data.error || 'Failed to fetch requisition')
        }
        const data = await res.json()
        setRequisition(data.requisition)
        setSalaryMin(String(data.requisition.salary_min))
        setSalaryMax(String(data.requisition.salary_max))
        setBookingLink(data.requisition.booking_link || '')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred')
      } finally {
        setLoading(false)
      }
    }
    fetchRequisition()
  }, [id])

  async function handleSaveSalary() {
    if (!requisition) return
    setSaving(true)
    setSaveMessage(null)

    try {
      const res = await fetch(`/api/requisitions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salary_min: salaryMin, salary_max: salaryMax }),
      })
      const data = await res.json()

      if (!res.ok) {
        setSaveMessage({ type: 'error', text: data.error || 'Failed to save' })
        return
      }

      setRequisition(prev => prev ? {
        ...prev,
        salary_min: data.requisition.salary_min,
        salary_max: data.requisition.salary_max,
      } : prev)
      setSaveMessage({ type: 'success', text: 'Salary range updated' })
      setTimeout(() => setSaveMessage(null), 3000)
    } catch {
      setSaveMessage({ type: 'error', text: 'Failed to save salary range' })
    } finally {
      setSaving(false)
    }
  }

  const salaryChanged = requisition && (
    salaryMin !== String(requisition.salary_min) ||
    salaryMax !== String(requisition.salary_max)
  )

  const linkChanged = requisition && bookingLink !== (requisition.booking_link || '')

  async function handleSaveBookingLink() {
    setSavingLink(true)
    setLinkMessage(null)
    try {
      const res = await fetch(`/api/requisitions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking_link: bookingLink }),
      })
      const data = await res.json()
      if (!res.ok) {
        setLinkMessage({ type: 'error', text: data.error || 'Failed to save' })
        return
      }
      setRequisition(prev => prev ? { ...prev, booking_link: data.requisition.booking_link } : prev)
      setLinkMessage({ type: 'success', text: 'Booking link saved' })
      setTimeout(() => setLinkMessage(null), 3000)
    } catch {
      setLinkMessage({ type: 'error', text: 'Failed to save booking link' })
    } finally {
      setSavingLink(false)
    }
  }

  async function handleClose(force = false) {
    setClosing(true)
    try {
      const res = await fetch(`/api/requisitions/${id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      })
      const data = await res.json()
      if (data.requiresConfirmation) {
        setCloseConfirm({ pendingCount: data.pendingCount })
        return
      }
      if (data.closed) {
        setRequisition(prev => prev ? { ...prev, status: 'closed' } : prev)
        setCloseConfirm(null)
      }
    } finally {
      setClosing(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  if (error || !requisition) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-gray-500">{error || 'Requisition not found'}</p>
        <Link href="/dashboard" className="text-[#4F46E5] hover:underline text-sm mt-2 inline-block">
          Back to Dashboard
        </Link>
      </div>
    )
  }

  const statusLabel: Record<string, { bg: string; text: string; label: string }> = {
    pending: { bg: 'bg-gray-100', text: 'text-gray-600', label: 'Pending' },
    form_generated: { bg: 'bg-yellow-100', text: 'text-yellow-800', label: 'Form Ready' },
    published: { bg: 'bg-green-100', text: 'text-green-800', label: 'Published' },
    closed: { bg: 'bg-red-100', text: 'text-red-600', label: 'Closed' },
  }
  const status = statusLabel[requisition.status] || statusLabel.pending

  const { user, profile } = useAuth()
  const isAdmin = profile?.role === 'people_ops_admin'
  const isOwner = requisition.user_id === user?.id
  const canClose = (isAdmin || isOwner) && requisition.status !== 'closed'

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Back link */}
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Dashboard
      </Link>

      {/* Header Card */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{requisition.title}</h1>
            <div className="flex items-center gap-4 mt-2 text-sm text-gray-500">
              <span className="flex items-center gap-1.5">
                <Briefcase className="w-4 h-4" />
                {requisition.department}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                {requisition.hiring_manager}
              </span>
              <span className="flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" />
                {new Date(requisition.created_at).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>
          </div>
          <span className={`inline-flex items-center text-xs font-medium px-3 py-1.5 rounded-full ${status.bg} ${status.text}`}>
            {status.label}
          </span>
        </div>
      </div>

      {/* Booking Link (editable) */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-6">
        <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <ExternalLink className="w-4 h-4 text-gray-500" />
          Interview Booking Link
        </h2>
        <div className="flex items-center gap-3">
          <input
            type="url"
            value={bookingLink}
            onChange={(e) => setBookingLink(e.target.value)}
            placeholder="https://calendly.com/..."
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#4F46E5] focus:ring-1 focus:ring-[#4F46E5] outline-none"
          />
          {bookingLink && (
            <a
              href={bookingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-400 hover:text-gray-600 transition-colors"
              title="Open link"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          {linkChanged && (
            <button
              onClick={handleSaveBookingLink}
              disabled={savingLink}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#4F46E5] text-white text-sm font-medium rounded-lg hover:bg-[#4338CA] disabled:opacity-50 transition-colors"
            >
              {savingLink ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save
            </button>
          )}
        </div>
        {linkMessage && (
          <p className={`text-xs mt-2 ${linkMessage.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
            {linkMessage.text}
          </p>
        )}
      </div>

      {/* Salary Range (editable) */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 mb-6">
        <h2 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-gray-500" />
          Salary Range (Monthly USD)
        </h2>
        <div className="flex items-end gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Minimum</label>
            <input
              type="number"
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              min="0"
              className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#4F46E5] focus:ring-1 focus:ring-[#4F46E5] outline-none"
            />
          </div>
          <span className="text-gray-400 pb-2">–</span>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Maximum</label>
            <input
              type="number"
              value={salaryMax}
              onChange={(e) => setSalaryMax(e.target.value)}
              min="0"
              className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#4F46E5] focus:ring-1 focus:ring-[#4F46E5] outline-none"
            />
          </div>
          {salaryChanged && (
            <button
              onClick={handleSaveSalary}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#4F46E5] text-white text-sm font-medium rounded-lg hover:bg-[#4338CA] disabled:opacity-50 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save
            </button>
          )}
        </div>
        {saveMessage && (
          <p className={`text-xs mt-2 ${saveMessage.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
            {saveMessage.text}
          </p>
        )}
      </div>

      {/* Quick Links */}
      <div className="flex gap-3 mb-6">
        <Link
          href={`/dashboard/applications?requisition_id=${requisition.id}`}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-50 transition-colors shadow-sm"
        >
          <Users className="w-4 h-4" />
          View Pipeline
        </Link>
        {requisition.form_schemas?.[0] && (
          <Link
            href={`/dashboard/forms/${requisition.form_schemas[0].id}/edit`}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 text-sm font-medium text-gray-700 rounded-lg hover:bg-gray-50 transition-colors shadow-sm"
          >
            Edit Form
          </Link>
        )}
        {canClose && (
          <button
            onClick={() => handleClose(false)}
            disabled={closing}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-orange-200 text-sm font-medium text-orange-700 rounded-lg hover:bg-orange-50 transition-colors shadow-sm disabled:opacity-50"
          >
            {closing ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
            Close Requisition
          </button>
        )}
      </div>

      {/* Job Description */}
      {requisition.jd_text && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-3">Job Description</h2>
          <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">
            {requisition.jd_text}
          </div>
        </div>
      )}

      {closeConfirm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-md w-full">
            <h3 className="text-base font-semibold text-gray-900 mb-2">Close without hiring?</h3>
            <p className="text-sm text-gray-600 mb-5">
              You are about to close this position without having hired someone.
              This will automatically reject {closeConfirm.pendingCount} pending applicant(s) and send them rejection emails.
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setCloseConfirm(null)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">
                Cancel
              </button>
              <button
                onClick={() => handleClose(true)}
                disabled={closing}
                className="px-4 py-2 text-sm font-medium bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
              >
                {closing ? 'Closing...' : 'Close Anyway'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
