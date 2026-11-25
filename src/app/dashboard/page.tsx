'use client'

import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import {
  Loader2,
  ExternalLink,
  Copy,
  Check,
  Plus,
  FileText,
  ChevronLeft,
  ChevronRight,
  Palette,
  Code,
  Megaphone,
  Headphones,
  Briefcase,
  FolderOpen,
} from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth-context'

interface Requisition {
  id: string
  created_at: string
  title: string
  department: string
  hiring_manager: string
  status: string
  form_schemas?: {
    id: string
    slug: string
    is_published: boolean
  }[]
  _applicationCount?: number
}

const ITEMS_PER_PAGE = 10

const DEPT_STYLES: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  Design: { bg: 'bg-purple-100', text: 'text-purple-800', icon: <Palette className="w-4 h-4" /> },
  Engineering: { bg: 'bg-blue-100', text: 'text-blue-800', icon: <Code className="w-4 h-4" /> },
  Marketing: { bg: 'bg-pink-100', text: 'text-pink-800', icon: <Megaphone className="w-4 h-4" /> },
  Sales: { bg: 'bg-yellow-100', text: 'text-yellow-800', icon: <Briefcase className="w-4 h-4" /> },
  Support: { bg: 'bg-indigo-100', text: 'text-indigo-800', icon: <Headphones className="w-4 h-4" /> },
}

function getDeptStyle(dept: string) {
  return DEPT_STYLES[dept] || { bg: 'bg-gray-100', text: 'text-gray-800', icon: <Briefcase className="w-4 h-4" /> }
}

const DEPT_ICON_COLORS: Record<string, { bg: string; text: string }> = {
  Design: { bg: 'bg-blue-100', text: 'text-blue-600' },
  Engineering: { bg: 'bg-green-100', text: 'text-green-600' },
  Marketing: { bg: 'bg-orange-100', text: 'text-orange-600' },
  Sales: { bg: 'bg-indigo-100', text: 'text-indigo-600' },
  Support: { bg: 'bg-purple-100', text: 'text-purple-600' },
  Finance: { bg: 'bg-emerald-100', text: 'text-emerald-600' },
  Product: { bg: 'bg-rose-100', text: 'text-rose-600' },
}

function getDeptIconColor(dept: string) {
  return DEPT_ICON_COLORS[dept] || { bg: 'bg-gray-100', text: 'text-gray-600' }
}

export default function DashboardPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'people_ops_admin'

  const [requisitions, setRequisitions] = useState<Requisition[]>([])
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState<string | null>(null)
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeConfirmModal, setCloseConfirmModal] = useState<{
    idsNeedingForce: string[]
    pendingCount: number
  } | null>(null)

  const fetchRequisitions = useCallback(async () => {
    try {
      const res = await fetch('/api/requisitions')
      const data = await res.json()
      setRequisitions(data.requisitions || [])
    } catch (error) {
      console.error('Error fetching requisitions:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRequisitions()
  }, [fetchRequisitions])

  const handlePublish = async (formId: string) => {
    setPublishing(formId)
    try {
      const res = await fetch(`/api/forms/${formId}/publish`, { method: 'POST' })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      fetchRequisitions()
    } catch (error) {
      console.error('Error publishing:', error)
      alert('Failed to publish form')
    } finally {
      setPublishing(null)
    }
  }

  const copyToClipboard = (slug: string) => {
    const url = `${window.location.origin}/apply/${slug}`
    navigator.clipboard.writeText(url)
    setCopiedSlug(slug)
    setTimeout(() => setCopiedSlug(null), 2000)
  }

  async function handleDeleteSelected() {
    if (!confirm(`Delete ${selectedIds.size} requisition(s)? This cannot be undone.`)) return
    setDeleting(true)
    await Promise.all([...selectedIds].map(id =>
      fetch(`/api/requisitions/${id}`, { method: 'DELETE' })
    ))
    setSelectedIds(new Set())
    fetchRequisitions()
    setDeleting(false)
  }

  async function handleCloseSelected() {
    setClosing(true)
    const ids = [...selectedIds]

    const results = await Promise.all(
      ids.map(id =>
        fetch(`/api/requisitions/${id}/close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force: false }),
        })
          .then(r => r.json())
          .then(data => ({ id, data }))
      )
    )

    const needForce = results.filter(r => r.data.requiresConfirmation)

    if (needForce.length > 0) {
      setClosing(false)
      setCloseConfirmModal({
        idsNeedingForce: needForce.map(r => r.id),
        pendingCount: needForce.reduce((sum, r) => sum + r.data.pendingCount, 0),
      })
      return
    }

    setSelectedIds(new Set())
    fetchRequisitions()
    setClosing(false)
  }

  async function handleConfirmClose() {
    if (!closeConfirmModal) return
    setClosing(true)
    await Promise.all(
      closeConfirmModal.idsNeedingForce.map(id =>
        fetch(`/api/requisitions/${id}/close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ force: true }),
        })
      )
    )
    setCloseConfirmModal(null)
    setSelectedIds(new Set())
    fetchRequisitions()
    setClosing(false)
  }

  // Pagination
  const totalPages = Math.ceil(requisitions.length / ITEMS_PER_PAGE)
  const paginatedReqs = requisitions.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  )

  const allPageSelected = paginatedReqs.length > 0 && paginatedReqs.every(r => selectedIds.has(r.id))
  const somePageSelected = paginatedReqs.some(r => selectedIds.has(r.id)) && !allPageSelected

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Page Header */}
      <div className="md:flex md:items-center md:justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            Ongoing Processes
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Manage your active job requisitions and candidate pipeline.
          </p>
        </div>
        <div className="mt-4 md:mt-0">
          <Link href="/dashboard/requisitions/new">
            <Button className="bg-[#291960] hover:bg-[#1a1040] text-white shadow-sm">
              <Plus className="w-4 h-4 mr-2" />
              Create a New Requisition
            </Button>
          </Link>
        </div>
      </div>

      {/* Bulk action toolbar */}
      {isAdmin && selectedIds.size > 0 && (
        <div className="mb-4 flex items-center gap-3 px-4 py-3 bg-gray-50 border border-gray-200 rounded-lg">
          <span className="text-sm text-gray-700 font-medium">{selectedIds.size} selected</span>
          <button
            onClick={handleDeleteSelected}
            disabled={deleting}
            className="text-sm text-red-600 hover:text-red-700 font-medium disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Delete Selected'}
          </button>
          <button
            onClick={handleCloseSelected}
            disabled={closing}
            className="text-sm text-orange-600 hover:text-orange-700 font-medium disabled:opacity-50"
          >
            {closing ? 'Closing...' : 'Close Selected'}
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Clear
          </button>
        </div>
      )}

      {/* Active Requisitions Table */}
      <div className="bg-white shadow-sm rounded-lg overflow-hidden border border-gray-200">
          <div className="px-6 py-5 border-b border-gray-200 flex justify-between items-center">
            <h3 className="text-lg font-medium text-gray-900">Active Requisitions</h3>
            {isAdmin && (
              <Link href="/dashboard/applications" className="text-[#291960] text-sm font-medium hover:text-[#1a1040]">
                View All Applications
              </Link>
            )}
          </div>

          {requisitions.length === 0 ? (
            <div className="px-6 py-12 text-center text-gray-500">
              <FolderOpen className="w-12 h-12 mx-auto text-gray-300 mb-3" />
              <p className="font-medium">No requisitions yet</p>
              <p className="text-sm mt-1">Create your first job requisition to get started.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {isAdmin && (
                        <th scope="col" className="px-4 py-3 w-10">
                          <input
                            type="checkbox"
                            ref={el => { if (el) el.indeterminate = somePageSelected }}
                            checked={allPageSelected}
                            onChange={e => {
                              if (e.target.checked) {
                                setSelectedIds(prev => new Set([...prev, ...paginatedReqs.map(r => r.id)]))
                              } else {
                                setSelectedIds(prev => {
                                  const next = new Set(prev)
                                  paginatedReqs.forEach(r => next.delete(r.id))
                                  return next
                                })
                              }
                            }}
                            className="w-4 h-4 rounded border-gray-300 text-[#291960] cursor-pointer"
                          />
                        </th>
                      )}
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department</th>
                      <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Posted</th>
                      <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                      <th scope="col" className="relative px-6 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {paginatedReqs.map((req) => {
                      const deptIcon = getDeptIconColor(req.department)
                      const deptStyle = getDeptStyle(req.department)
                      const hasForm = req.form_schemas && req.form_schemas.length > 0
                      const isPublished = hasForm && req.form_schemas![0].is_published

                      return (
                        <tr key={req.id} className="hover:bg-gray-50 transition-colors">
                          {isAdmin && (
                            <td className="px-4 py-4 w-10">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(req.id)}
                                onChange={e => {
                                  setSelectedIds(prev => {
                                    const next = new Set(prev)
                                    if (e.target.checked) next.add(req.id)
                                    else next.delete(req.id)
                                    return next
                                  })
                                }}
                                className="w-4 h-4 rounded border-gray-300 text-[#291960] cursor-pointer"
                              />
                            </td>
                          )}
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className={`flex-shrink-0 h-8 w-8 ${deptIcon.bg} rounded-full flex items-center justify-center ${deptIcon.text}`}>
                                {getDeptStyle(req.department).icon}
                              </div>
                              <div className="ml-4">
                                <Link
                                  href={`/dashboard/applications?requisition_id=${req.id}`}
                                  className="text-sm font-medium text-gray-900 hover:text-[#291960] transition-colors"
                                >
                                  {req.title}
                                </Link>
                                <div className="text-xs text-gray-500">{req.hiring_manager}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${deptStyle.bg} ${deptStyle.text}`}>
                              {req.department}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            {new Date(req.created_at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-center">
                            <span className={`px-2 py-1 text-xs rounded-full font-medium ${
                              req.status === 'closed'
                                ? 'bg-orange-100 text-orange-700'
                                : req.status === 'published'
                                ? 'bg-green-100 text-green-800'
                                : req.status === 'form_generated'
                                ? 'bg-yellow-100 text-yellow-800'
                                : 'bg-gray-100 text-gray-600'
                            }`}>
                              {req.status === 'closed' ? 'Closed' : req.status === 'form_generated' ? 'Form Ready' : req.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                            <Link
                              href={`/dashboard/requisitions/${req.id}`}
                              className="text-gray-400 hover:text-gray-600"
                              title="View requisition details"
                            >
                              <FileText className="w-4 h-4 inline" />
                            </Link>
                            {hasForm && isPublished && (
                              <>
                                <button
                                  onClick={() => copyToClipboard(req.form_schemas![0].slug)}
                                  className="text-gray-400 hover:text-gray-600"
                                  title="Copy link"
                                >
                                  {copiedSlug === req.form_schemas![0].slug ? (
                                    <Check className="w-4 h-4 inline text-green-500" />
                                  ) : (
                                    <Copy className="w-4 h-4 inline" />
                                  )}
                                </button>
                                <a
                                  href={`/apply/${req.form_schemas![0].slug}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-gray-400 hover:text-gray-600"
                                  title="View form"
                                >
                                  <ExternalLink className="w-4 h-4 inline" />
                                </a>
                              </>
                            )}
                            {hasForm && !isPublished && (
                              <button
                                onClick={() => handlePublish(req.form_schemas![0].id)}
                                disabled={publishing === req.form_schemas![0].id}
                                className="text-[#291960] hover:text-[#1a1040] text-sm font-medium disabled:opacity-50"
                              >
                                {publishing === req.form_schemas![0].id ? (
                                  <Loader2 className="w-4 h-4 inline animate-spin" />
                                ) : (
                                  'Publish'
                                )}
                              </button>
                            )}
                            {hasForm && (
                              <Link
                                href={`/dashboard/forms/${req.form_schemas![0].id}/edit`}
                                className="text-[#291960] hover:text-[#1a1040] font-medium"
                              >
                                Manage
                              </Link>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="bg-gray-50 px-4 py-3 flex items-center justify-between border-t border-gray-200 sm:px-6">
                  <div>
                    <p className="text-sm text-gray-500">
                      Showing <span className="font-medium text-gray-900">{(currentPage - 1) * ITEMS_PER_PAGE + 1}</span> to{' '}
                      <span className="font-medium text-gray-900">{Math.min(currentPage * ITEMS_PER_PAGE, requisitions.length)}</span> of{' '}
                      <span className="font-medium text-gray-900">{requisitions.length}</span> results
                    </p>
                  </div>
                  <nav className="inline-flex rounded-md shadow-sm -space-x-px">
                    <button
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${
                          page === currentPage
                            ? 'z-10 bg-indigo-50 border-[#291960] text-[#291960]'
                            : 'bg-white border-gray-300 text-gray-500 hover:bg-gray-50'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                    <button
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </nav>
                </div>
              )}
            </>
          )}
        </div>

      {/* Footer */}
      <footer className="mt-12 pt-6 border-t border-gray-200">
        <p className="text-center text-sm text-gray-400">
          &copy; {new Date().getFullYear()} HireDesk Inc. All rights reserved.
        </p>
      </footer>

      {closeConfirmModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-xl shadow-lg p-6 max-w-md w-full">
            <h3 className="text-base font-semibold text-gray-900 mb-2">Close without hiring?</h3>
            <p className="text-sm text-gray-600 mb-5">
              {closeConfirmModal.idsNeedingForce.length} requisition(s) have no hired candidate.
              Closing will automatically reject {closeConfirmModal.pendingCount} pending applicant(s).
            </p>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setCloseConfirmModal(null)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">
                Cancel
              </button>
              <button
                onClick={handleConfirmClose}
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
