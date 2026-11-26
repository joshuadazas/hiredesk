'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Mail, ExternalLink, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface OutboxRow {
  id: string
  created_at: string
  template: string
  to_email: string
  to_name: string
  subject: string
  html: string
  action_url: string | null
  status: string
  provider: string
  error: string | null
}

const TEMPLATE_LABELS: Record<string, string> = {
  video_request: 'Video request',
  interview_invite: 'Interview invite',
  chro_interview: 'CHRO interview',
  rejection: 'Rejection',
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleString()
}

export default function OutboxPage() {
  const [rows, setRows] = useState<OutboxRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<OutboxRow | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/outbox')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load')
      setRows(data.rows ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load outbox')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Mail className="w-7 h-7 text-indigo-600" />
            Outbox
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Captured candidate emails (demo mode). Nothing is delivered to real inboxes.
          </p>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}>
          Refresh
        </Button>
      </div>

      {loading && (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 text-sm">{error}</div>
      )}

      {!loading && !error && rows.length === 0 && (
        <p className="text-gray-500 text-sm">No captured emails yet.</p>
      )}

      {!loading && rows.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Template</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-gray-50 cursor-pointer"
                  onClick={() => setPreview(row)}
                >
                  <td className="px-4 py-3 whitespace-nowrap text-gray-600">{formatTime(row.created_at)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                      {TEMPLATE_LABELS[row.template] ?? row.template}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-900">
                    {row.to_name}
                    <span className="block text-xs text-gray-500">{row.to_email}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-700 max-w-xs truncate">{row.subject}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                        row.status === 'captured'
                          ? 'bg-amber-50 text-amber-800'
                          : row.status === 'sent'
                            ? 'bg-green-50 text-green-800'
                            : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between px-4 py-3 border-b border-gray-200">
              <div>
                <p className="font-semibold text-gray-900">{preview.subject}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {preview.to_name} · {preview.to_email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="text-gray-400 hover:text-gray-600 p-1"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 p-4 overflow-auto">
              <iframe
                title="Email preview"
                sandbox=""
                srcDoc={preview.html}
                className="w-full border border-gray-200 rounded-lg bg-white"
                style={{ minHeight: '320px' }}
              />
            </div>
            <div className="px-4 py-3 border-t border-gray-200 flex flex-wrap gap-2 justify-end">
              {preview.action_url && (
                <a
                  href={preview.action_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:text-indigo-800"
                >
                  <ExternalLink className="w-4 h-4" />
                  Open link as candidate
                </a>
              )}
              {preview.error && (
                <p className="text-xs text-red-600 mr-auto">Error: {preview.error}</p>
              )}
              <Button variant="outline" onClick={() => setPreview(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}