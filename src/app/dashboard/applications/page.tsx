'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import {
  Loader2,
  ArrowLeft,
  Search,
  ChevronUp,
  ChevronDown,
  Users,
  Star,
  TrendingUp,
  Calendar,
  Video,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Eye,
  RefreshCw,
} from 'lucide-react'
import type {
  ApplicationStatus,
  VideoAnalysisResult,
  AIReasoningData,
} from '@/types/database'

// ---------- Types ----------

interface ApplicationRow {
  id: string
  created_at: string
  applicant_email: string
  applicant_name: string
  responses: Record<string, unknown>
  ai_score: number | null
  ai_reasoning: AIReasoningData | null
  ai_match_tier: string | null
  ranking_status: string
  video_token: string | null
  video_request_sent_at: string | null
  video_url: string | null
  video_analysis: VideoAnalysisResult | null
  video_score: number | null
  application_status: ApplicationStatus
  form_schemas: {
    job_title: string
    department: string
    slug: string
    requisition_id: string
  }
}

// ---------- Helpers ----------

const ITEMS_PER_PAGE = 10

type SortField = 'name' | 'date' | 'ai_score' | 'video_score' | 'status'
type SortDir = 'asc' | 'desc'

const TIER_STYLES: Record<string, { bg: string; text: string; dot: string }> = {
  'Top Match': { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  'Good Fit': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  'Average': { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  'Low Fit': { bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-500' },
}

const STATUS_STYLES: Record<ApplicationStatus, {
  bg: string; text: string; label: string;
  dot: string; avatarBg: string; avatarText: string
}> = {
  application_received: { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Application Received', dot: 'bg-gray-400',    avatarBg: 'bg-gray-100',    avatarText: 'text-gray-500'    },
  video_requested:      { bg: 'bg-gray-100',    text: 'text-gray-600',    label: 'Video Requested',      dot: 'bg-gray-400',    avatarBg: 'bg-gray-100',    avatarText: 'text-gray-500'    },
  video_submitted:      { bg: 'bg-purple-100',  text: 'text-purple-700',  label: 'Video Submitted',      dot: 'bg-purple-500',  avatarBg: 'bg-purple-100',  avatarText: 'text-purple-700'  },
  hm_interview:         { bg: 'bg-yellow-100',  text: 'text-yellow-700',  label: 'HM Interview',         dot: 'bg-yellow-500',  avatarBg: 'bg-yellow-100',  avatarText: 'text-yellow-700'  },
  business_case:        { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'Business Case',        dot: 'bg-blue-500',    avatarBg: 'bg-blue-100',    avatarText: 'text-blue-700'    },
  chro_interview:       { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'CHRO Interview',       dot: 'bg-emerald-500', avatarBg: 'bg-emerald-100', avatarText: 'text-emerald-700' },
  rejected:             { bg: 'bg-red-50',      text: 'text-red-600',     label: 'Rejected',             dot: 'bg-red-500',     avatarBg: 'bg-red-50',      avatarText: 'text-red-500'     },
  hired:                { bg: 'bg-green-100',   text: 'text-green-800',   label: 'Hired',                dot: 'bg-green-500',   avatarBg: 'bg-green-100',   avatarText: 'text-green-800'   },
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function ScoreBadge({ score, size = 'md' }: { score: number | null; size?: 'sm' | 'md' }) {
  if (score === null) return <span className="text-xs text-gray-400">N/A</span>
  const color =
    score >= 75 ? 'text-emerald-600' : score >= 50 ? 'text-amber-600' : 'text-red-600'
  const bgColor =
    score >= 75 ? 'bg-emerald-50' : score >= 50 ? 'bg-amber-50' : 'bg-red-50'
  return (
    <span
      className={`inline-flex items-center justify-center font-semibold rounded-md ${color} ${bgColor} ${
        size === 'sm' ? 'text-xs px-1.5 py-0.5 min-w-[32px]' : 'text-sm px-2 py-1 min-w-[40px]'
      }`}
    >
      {score}
    </span>
  )
}

function VideoStatusIndicator({ app }: { app: ApplicationRow }) {
  if (app.video_url) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">
        <Video className="w-3 h-3" /> Submitted
      </span>
    )
  }
  if (app.video_request_sent_at) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
        <Video className="w-3 h-3" /> Requested
      </span>
    )
  }
  return <span className="text-xs text-gray-400">No video</span>
}

// ---------- Sort column header ----------

function SortHeader({
  label,
  field,
  currentSort,
  currentDir,
  onSort,
}: {
  label: string
  field: SortField
  currentSort: SortField
  currentDir: SortDir
  onSort: (f: SortField) => void
}) {
  const active = currentSort === field
  return (
    <button
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 uppercase tracking-wider hover:text-gray-900 transition-colors group"
    >
      {label}
      <span className={`flex flex-col ${active ? 'text-[#291960]' : 'text-gray-300 group-hover:text-gray-400'}`}>
        <ChevronUp className={`w-3 h-3 -mb-1 ${active && currentDir === 'asc' ? 'text-[#291960]' : ''}`} />
        <ChevronDown className={`w-3 h-3 ${active && currentDir === 'desc' ? 'text-[#291960]' : ''}`} />
      </span>
    </button>
  )
}

// ---------- Status Select ----------

const ALL_STATUSES: ApplicationStatus[] = [
  'application_received',
  'video_requested',
  'video_submitted',
  'hm_interview',
  'business_case',
  'chro_interview',
  'rejected',
  'hired',
]

function StatusSelect({
  applicationId,
  currentStatus,
  onStatusChange,
}: {
  applicationId: string
  currentStatus: ApplicationStatus
  onStatusChange: (id: string, newStatus: ApplicationStatus) => void
}) {
  const [saving, setSaving] = useState(false)
  const style = STATUS_STYLES[currentStatus] || STATUS_STYLES.application_received

  async function handleChange(value: string) {
    const newStatus = value as ApplicationStatus
    if (newStatus === currentStatus) return

    const previousStatus = currentStatus
    onStatusChange(applicationId, newStatus) // optimistic update
    setSaving(true)

    try {
      const res = await fetch(`/api/applications/${applicationId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!res.ok) {
        throw new Error('Failed to update status')
      }
    } catch {
      onStatusChange(applicationId, previousStatus) // revert
    } finally {
      setSaving(false)
    }
  }

  return (
    <Select value={currentStatus} onValueChange={handleChange} disabled={saving}>
      <SelectTrigger
        size="sm"
        className={`border-0 shadow-none text-xs font-medium rounded-full px-2.5 py-1 h-auto ${style.bg} ${style.text} ${saving ? 'opacity-60' : ''}`}
      >
        {saving ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          style.label
        )}
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={4}>
        {ALL_STATUSES.map(s => {
          const sStyle = STATUS_STYLES[s]
          return (
            <SelectItem key={s} value={s}>
              <span className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${sStyle.dot}`} />
                {sStyle.label}
              </span>
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

// ---------- Main Component ----------

export default function ApplicationsPage() {
  const searchParams = useSearchParams()
  const requisitionId = searchParams.get('requisition_id')

  const [applications, setApplications] = useState<ApplicationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('ai_score')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [page, setPage] = useState(1)
  const [filterTier, setFilterTier] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [requisitionInfo, setRequisitionInfo] = useState<{ title: string; department: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkStatus, setBulkStatus] = useState<ApplicationStatus | ''>('')
  const [bulkUpdating, setBulkUpdating] = useState(false)

  useEffect(() => {
    async function fetchApplications() {
      try {
        const res = await fetch('/api/applications')
        const data = await res.json()
        setApplications(data.applications || [])
      } catch (error) {
        console.error('Error:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchApplications()
  }, [])

  useEffect(() => {
    if (!requisitionId) {
      setRequisitionInfo(null)
      return
    }
    async function fetchRequisition() {
      try {
        const res = await fetch(`/api/requisitions/${requisitionId}`)
        if (res.ok) {
          const data = await res.json()
          setRequisitionInfo({ title: data.requisition.title, department: data.requisition.department })
        }
      } catch {
        // fall back to deriving from applications
      }
    }
    fetchRequisition()
  }, [requisitionId])

  // Reset to page 1 when switching pipeline (requisition filter)
  useEffect(() => {
    setPage(1)
  }, [requisitionId])

  // When filtering by requisition, show that job's title; otherwise "All Positions"
  const jobTitle = requisitionInfo?.title ?? (requisitionId ? 'Loading...' : 'All Positions')
  const department = requisitionInfo?.department ?? ''
  const pipelineCount = requisitionId
    ? applications.filter(a => a.form_schemas?.requisition_id === requisitionId).length
    : applications.length

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
    setPage(1)
  }

  function handleStatusChange(id: string, newStatus: ApplicationStatus) {
    setApplications(prev =>
      prev.map(a => (a.id === id ? { ...a, application_status: newStatus } : a))
    )
  }

  async function handleResetVideo(app: ApplicationRow) {
    const confirmed = window.confirm(
      `Resend video link to ${app.applicant_name}? This will send them a new email.`
    )
    if (!confirmed) return

    try {
      const res = await fetch(`/api/applications/${app.id}/reset-video`, { method: 'POST' })
      if (!res.ok) throw new Error('Failed to reset video link')
      const data = await res.json()
      setApplications(prev =>
        prev.map(a =>
          a.id === app.id
            ? { ...a, application_status: 'video_requested', video_request_sent_at: data.video_request_sent_at, video_token: data.video_token }
            : a
        )
      )
    } catch {
      alert('Failed to reset video link. Please try again.')
    }
  }

  async function handleBulkStatusChange() {
    if (!bulkStatus) return
    setBulkUpdating(true)
    const res = await fetch('/api/applications/bulk-status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [...selectedIds], status: bulkStatus }),
    })
    if (res.ok) {
      const s = bulkStatus as ApplicationStatus
      setApplications(prev => prev.map(a => selectedIds.has(a.id) ? { ...a, application_status: s } : a))
    }
    setSelectedIds(new Set())
    setBulkStatus('')
    setBulkUpdating(false)
  }

  // Filter + sort + paginate
  const filtered = useMemo(() => {
    let result = [...applications]

    // Filter by requisition (pipeline view)
    if (requisitionId) {
      result = result.filter(a => a.form_schemas?.requisition_id === requisitionId)
    }

    // Search
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(
        a =>
          a.applicant_name.toLowerCase().includes(q) ||
          a.applicant_email.toLowerCase().includes(q)
      )
    }

    // Tier filter
    if (filterTier !== 'all') {
      result = result.filter(a => a.ai_match_tier === filterTier)
    }

    // Status filter
    if (filterStatus !== 'all') {
      result = result.filter(a => a.application_status === filterStatus)
    }

    // Sort
    result.sort((a, b) => {
      let cmp = 0
      switch (sortField) {
        case 'name':
          cmp = a.applicant_name.localeCompare(b.applicant_name)
          break
        case 'date':
          cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          break
        case 'ai_score':
          cmp = (a.ai_score ?? -1) - (b.ai_score ?? -1)
          break
        case 'video_score':
          cmp = (a.video_score ?? -1) - (b.video_score ?? -1)
          break
        case 'status': {
          const order: Record<ApplicationStatus, number> = {
            hired: 8,
            chro_interview: 7,
            business_case: 6,
            hm_interview: 5,
            video_submitted: 4,
            video_requested: 3,
            application_received: 2,
            rejected: 1,
          }
          cmp = (order[a.application_status] || 0) - (order[b.application_status] || 0)
          break
        }
      }
      return sortDir === 'asc' ? cmp : -cmp
    })

    return result
  }, [applications, requisitionId, search, filterTier, filterStatus, sortField, sortDir])

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE))
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE)

  const allFilteredSelected = filtered.length > 0 && filtered.every(a => selectedIds.has(a.id))
  const someFilteredSelected = filtered.some(a => selectedIds.has(a.id)) && !allFilteredSelected

  // Stats (for current view: all or single requisition pipeline)
  const stats = useMemo(() => {
    const list = requisitionId
      ? applications.filter(a => a.form_schemas?.requisition_id === requisitionId)
      : applications
    const total = list.length
    const topMatch = list.filter(a => a.ai_match_tier === 'Top Match').length
    const goodFit = list.filter(a => a.ai_match_tier === 'Good Fit').length
    const interviewing = list.filter(a =>
      a.application_status === 'hm_interview' ||
      a.application_status === 'business_case' ||
      a.application_status === 'chro_interview'
    ).length
    return { total, topMatch, goodFit, interviewing }
  }, [applications, requisitionId])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <Link href="/dashboard" className="hover:text-gray-900 transition-colors">
          Dashboard
        </Link>
        <span>/</span>
        <span className="text-gray-900 font-medium">Applicant Ranking</span>
      </div>

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{jobTitle}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {department && <span>{department} &middot; </span>}
            {pipelineCount} applicant{pipelineCount !== 1 ? 's' : ''}
            {requisitionId && <span className="text-gray-400"> (pipeline)</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {requisitionId && (
            <Link href={`/dashboard/requisitions/${requisitionId}`}>
              <Button variant="outline" size="sm" className="gap-2">
                View Requisition Details
              </Button>
            </Link>
          )}
          <Link href="/dashboard">
            <Button variant="outline" size="sm" className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              Back to Dashboard
            </Button>
          </Link>
        </div>
      </div>

      {/* AI Ranking Banner */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 mb-6 flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-indigo-600 mt-0.5 flex-shrink-0" />
        <div>
          <h3 className="text-sm font-semibold text-indigo-800 mb-1">AI-Powered Ranking Active</h3>
          <p className="text-sm text-indigo-600">
            Candidates are automatically scored based on job requirements match, salary fit, and video analysis.
            Scores update as new data becomes available.
          </p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
              <Users className="w-5 h-5 text-gray-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
              <p className="text-xs text-gray-500">Total Applicants</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <Star className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.topMatch}</p>
              <p className="text-xs text-gray-500">Top Match (AI)</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.goodFit}</p>
              <p className="text-xs text-gray-500">Good Fit (AI)</p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center">
              <Calendar className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900">{stats.interviewing}</p>
              <p className="text-xs text-gray-500">Interviewing</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6">
        <div className="p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1) }}
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#291960] focus:border-transparent"
            />
          </div>

          {/* Tier filter */}
          <select
            value={filterTier}
            onChange={e => { setFilterTier(e.target.value); setPage(1) }}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#291960] bg-white"
          >
            <option value="all">All Tiers</option>
            <option value="Top Match">Top Match</option>
            <option value="Good Fit">Good Fit</option>
            <option value="Average">Average</option>
            <option value="Low Fit">Low Fit</option>
          </select>

          {/* Status filter */}
          <select
            value={filterStatus}
            onChange={e => { setFilterStatus(e.target.value); setPage(1) }}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#291960] bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="application_received">Application Received</option>
            <option value="video_requested">Video Requested</option>
            <option value="video_submitted">Video Submitted</option>
            <option value="hm_interview">HM Interview</option>
            <option value="business_case">Business Case</option>
            <option value="chro_interview">CHRO Interview</option>
            <option value="rejected">Rejected</option>
            <option value="hired">Hired</option>
          </select>
        </div>
      </div>

      {/* Bulk action toolbar */}
      {selectedIds.size > 0 && (
        <div className="mb-4 flex items-center gap-3 px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg">
          <span className="text-sm text-gray-700 font-medium">{selectedIds.size} selected</span>
          <select
            value={bulkStatus}
            onChange={e => setBulkStatus(e.target.value as ApplicationStatus | '')}
            className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#291960] bg-white"
          >
            <option value="">Change status to...</option>
            {ALL_STATUSES.map(s => (
              <option key={s} value={s}>{STATUS_STYLES[s].label}</option>
            ))}
          </select>
          <button
            onClick={handleBulkStatusChange}
            disabled={!bulkStatus || bulkUpdating}
            className="text-sm bg-[#291960] text-white px-3 py-1.5 rounded-lg font-medium disabled:opacity-50 hover:bg-[#1a1040]"
          >
            {bulkUpdating ? 'Applying...' : 'Apply'}
          </button>
          <button
            onClick={() => { setSelectedIds(new Set()); setBulkStatus('') }}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Clear
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {applications.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-medium">No applications received yet.</p>
            <p className="text-sm text-gray-400 mt-1">Applications will appear here once candidates submit.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Search className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-medium">No matching results.</p>
            <p className="text-sm text-gray-400 mt-1">Try adjusting your search or filters.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    <th className="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        ref={el => { if (el) el.indeterminate = someFilteredSelected }}
                        checked={allFilteredSelected}
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedIds(new Set(filtered.map(a => a.id)))
                          } else {
                            setSelectedIds(new Set())
                          }
                        }}
                        className="w-4 h-4 rounded border-gray-300 cursor-pointer"
                      />
                    </th>
                    <th className="text-left px-4 py-3">
                      <SortHeader label="Candidate" field="name" currentSort={sortField} currentDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="text-left px-4 py-3">
                      <SortHeader label="Applied" field="date" currentSort={sortField} currentDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="text-left px-4 py-3">
                      <SortHeader label="AI Score" field="ai_score" currentSort={sortField} currentDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="text-left px-4 py-3">
                      <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">AI Tier</span>
                    </th>
                    <th className="text-left px-4 py-3">
                      <SortHeader label="Video Score" field="video_score" currentSort={sortField} currentDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="text-left px-4 py-3">
                      <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Video Status</span>
                    </th>
                    <th className="text-left px-4 py-3">
                      <SortHeader label="Status" field="status" currentSort={sortField} currentDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="text-left px-4 py-3">
                      <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginated.map(app => {
                    const tierStyle = TIER_STYLES[app.ai_match_tier || '']
                    const appStyle = STATUS_STYLES[app.application_status] || STATUS_STYLES.application_received

                    return (
                      <tr key={app.id} className="group">
                        <td className="px-4 py-3 w-10">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(app.id)}
                            onChange={e => {
                              setSelectedIds(prev => {
                                const next = new Set(prev)
                                if (e.target.checked) next.add(app.id)
                                else next.delete(app.id)
                                return next
                              })
                            }}
                            className="w-4 h-4 rounded border-gray-300 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs flex-shrink-0 ${appStyle.avatarBg} ${appStyle.avatarText}`}>
                              {getInitials(app.applicant_name)}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-gray-900 truncate">{app.applicant_name}</p>
                              <p className="text-xs text-gray-500 truncate">{app.applicant_email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-sm text-gray-600">{formatDate(app.created_at)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <ScoreBadge score={app.ai_score} />
                        </td>
                        <td className="px-4 py-3">
                          {tierStyle ? (
                            <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${tierStyle.bg} ${tierStyle.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${tierStyle.dot}`} />
                              {app.ai_match_tier}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">
                              {app.ranking_status === 'processing' ? 'Processing...' : 'Pending'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <ScoreBadge score={app.video_score ?? null} />
                        </td>
                        <td className="px-4 py-3">
                          <VideoStatusIndicator app={app} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusSelect
                            applicationId={app.id}
                            currentStatus={app.application_status}
                            onStatusChange={handleStatusChange}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <Link
                              href={`/dashboard/applications/${app.id}`}
                              className="text-gray-400 hover:text-[#291960] transition-colors p-1 rounded inline-block"
                              title="View details"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                            {(app.application_status === 'video_requested' || app.application_status === 'video_submitted') && (
                              <button
                                onClick={() => handleResetVideo(app)}
                                className="text-gray-400 hover:text-indigo-600 transition-colors p-1 rounded"
                                title="Reset video link"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between">
              <p className="text-sm text-gray-500">
                Showing {(page - 1) * ITEMS_PER_PAGE + 1}–{Math.min(page * ITEMS_PER_PAGE, filtered.length)} of{' '}
                {filtered.length} result{filtered.length !== 1 ? 's' : ''}
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                      page === p
                        ? 'bg-[#291960] text-white'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
