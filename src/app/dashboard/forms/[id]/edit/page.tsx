'use client'

import { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StepIndicator } from '@/components/ui/step-indicator'
import {
  Loader2,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Sparkles,
  GripVertical,
  Pencil,
  Eye,
  Rocket,
  ArrowLeft,
  AlertTriangle,
  RotateCcw,
  Check,
  X,
} from 'lucide-react'
import type { FormSchemaData, FormField } from '@/types/database'

const FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'email', label: 'Email' },
  { value: 'tel', label: 'Phone' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'checkbox', label: 'Checkbox (Multiple)' },
  { value: 'scale', label: 'Scale (1-5)' },
  { value: 'salary', label: 'Salary (Monthly USD)' },
]

function generateFieldId(fields: FormField[]): string {
  const existingIds = fields.map(f => {
    const match = f.id.match(/field_(\d+)/)
    return match ? parseInt(match[1], 10) : 0
  })
  const maxId = Math.max(0, ...existingIds)
  return `field_${maxId + 1}`
}

interface FormData {
  id: string
  job_title: string
  department: string
  hiring_manager?: string
  slug: string
  is_published: boolean
  schema: FormSchemaData
  requisition_id?: string
}

export default function EditFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()

  const [form, setForm] = useState<FormData | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // For adding new fields
  const [showAddField, setShowAddField] = useState(false)
  const [newFieldType, setNewFieldType] = useState<string>('text')
  const [newFieldLabel, setNewFieldLabel] = useState('')
  const [newFieldRequired, setNewFieldRequired] = useState(false)
  const [newFieldOptions, setNewFieldOptions] = useState('')

  // Inline edit state: index of field being edited, or null
  const [editingFieldIndex, setEditingFieldIndex] = useState<number | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [editRequired, setEditRequired] = useState(false)
  const [editOptions, setEditOptions] = useState<string[]>([])

  useEffect(() => {
    async function fetchForm() {
      try {
        const res = await fetch(`/api/forms/${id}`)
        const data = await res.json()

        if (!res.ok) {
          setError(data.error || 'Failed to load form')
          return
        }

        setForm({
          id: data.form.id,
          job_title: data.form.job_title,
          department: data.form.department,
          hiring_manager: data.form.hiring_manager,
          slug: data.form.slug,
          is_published: data.form.is_published,
          schema: data.form.schema as FormSchemaData,
          requisition_id: data.form.requisition_id,
        })
      } catch (err) {
        setError('Failed to load form')
        console.error(err)
      } finally {
        setLoading(false)
      }
    }

    fetchForm()
  }, [id])

  const handleSave = async () => {
    if (!form) return

    setSaving(true)
    try {
      const res = await fetch(`/api/forms/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schema: form.schema,
          job_title: form.schema.job_title,
          department: form.schema.department,
        })
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save form'
      alert(message)
    } finally {
      setSaving(false)
    }
  }

  const handlePublish = async () => {
    if (!form) return
    // Save first
    await handleSave()

    setPublishing(true)
    try {
      const res = await fetch(`/api/forms/${id}/publish`, { method: 'POST' })
      const data = await res.json()
      if (data.error) throw new Error(data.error)

      router.push(`/dashboard/forms/${id}/published`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to publish'
      alert(message)
    } finally {
      setPublishing(false)
    }
  }

  // Field editing functions
  const updateField = (index: number, updates: Partial<FormField>) => {
    if (!form) return
    const newFields = [...form.schema.fields]
    newFields[index] = { ...newFields[index], ...updates }
    setForm({ ...form, schema: { ...form.schema, fields: newFields } })
  }

  const deleteField = (index: number) => {
    if (!form) return
    const newFields = form.schema.fields.filter((_, i) => i !== index)
    setForm({ ...form, schema: { ...form.schema, fields: newFields } })
  }

  const moveField = (index: number, direction: 'up' | 'down') => {
    if (!form) return
    const newFields = [...form.schema.fields]
    const targetIndex = direction === 'up' ? index - 1 : index + 1
    if (targetIndex < 0 || targetIndex >= newFields.length) return
    ;[newFields[index], newFields[targetIndex]] = [newFields[targetIndex], newFields[index]]
    setForm({ ...form, schema: { ...form.schema, fields: newFields } })
  }

  const addField = () => {
    if (!form || !newFieldLabel.trim()) return

    const newField: FormField = {
      id: generateFieldId(form.schema.fields),
      type: newFieldType as FormField['type'],
      label: newFieldLabel.trim(),
      required: newFieldRequired,
    }

    if (newFieldType === 'checkbox' && newFieldOptions.trim()) {
      newField.options = newFieldOptions.split(',').map(o => o.trim()).filter(Boolean)
    }

    if (newFieldType === 'scale') {
      newField.min = 1
      newField.max = 5
    }

    setForm({
      ...form,
      schema: { ...form.schema, fields: [...form.schema.fields, newField] }
    })

    setNewFieldLabel('')
    setNewFieldRequired(false)
    setNewFieldOptions('')
    setShowAddField(false)
  }

  const startEditingField = (index: number) => {
    const field = form!.schema.fields[index]
    setEditingFieldIndex(index)
    setEditLabel(field.label)
    setEditRequired(field.required ?? false)
    setEditOptions(Array.isArray(field.options) ? [...field.options] : [])
  }

  const applyEdit = () => {
    if (!form || editingFieldIndex === null) return
    const updates: Partial<FormField> = {
      label: editLabel.trim() || form.schema.fields[editingFieldIndex].label,
      required: editRequired,
    }
    if (form.schema.fields[editingFieldIndex].type === 'checkbox') {
      updates.options = editOptions.filter(Boolean)
    }
    updateField(editingFieldIndex, updates)
    setEditingFieldIndex(null)
  }

  const cancelEdit = () => {
    setEditingFieldIndex(null)
  }

  const addEditOption = () => {
    setEditOptions([...editOptions, ''])
  }

  const updateEditOption = (optIndex: number, value: string) => {
    const next = [...editOptions]
    next[optIndex] = value
    setEditOptions(next)
  }

  const removeEditOption = (optIndex: number) => {
    setEditOptions(editOptions.filter((_, i) => i !== optIndex))
  }

  // Determine if a field is "AI generated" (original fields from generation)
  const isAiGenerated = (field: FormField) => {
    return field.type === 'textarea' && field.required
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <div className="bg-white border border-gray-200 rounded-xl p-6 max-w-md w-full text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-full bg-red-50 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-red-500" />
          </div>
          <h2 className="text-lg font-semibold">Error</h2>
          <p className="text-sm text-gray-600">{error}</p>
          <Link href="/dashboard">
            <Button variant="outline">Back to Dashboard</Button>
          </Link>
        </div>
      </div>
    )
  }

  if (!form) return null

  const steps = [
    { label: 'Create', status: 'completed' as const },
    { label: 'Review', status: form.is_published ? 'completed' as const : 'active' as const },
    { label: 'Publish', status: form.is_published ? 'completed' as const : 'upcoming' as const },
  ]

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Review Application Form</h2>
          <p className="text-gray-500 mt-1">
            Customize the AI-generated questions for the {form.job_title} role.
          </p>
        </div>
        <div className="mt-4 md:mt-0 flex items-center gap-2">
          <StepIndicator steps={steps} />
        </div>
      </div>

      {/* Published warning */}
      {form.is_published && (
        <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
          <strong>Note:</strong> This form is published. Changes will be immediately visible to applicants.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Form Fields */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            {/* Header */}
            <div className="bg-gray-50 border-b border-gray-200 px-6 py-4 flex justify-between items-center">
              <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#291960]" />
                Generated Form Fields
              </h3>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => {/* TODO: reset to default */}}
                >
                  <RotateCcw className="w-3 h-3 mr-1" />
                  Reset to Default
                </Button>
                <Button
                  size="sm"
                  className="text-xs bg-indigo-50 text-[#291960] border-transparent hover:bg-indigo-100"
                  variant="outline"
                  onClick={() => setShowAddField(true)}
                >
                  <Plus className="w-3 h-3 mr-1" />
                  Add Field
                </Button>
              </div>
            </div>

            {/* Fields */}
            <div className="p-6 space-y-4">
              {form.schema.fields.map((field, idx) => {
                const aiField = isAiGenerated(field)
                const isEditing = editingFieldIndex === idx

                return (
                  <div
                    key={field.id}
                    className={`group relative flex items-start gap-4 p-4 rounded-lg border transition-all cursor-default ${
                      aiField
                        ? 'border-blue-100 bg-blue-50/30'
                        : 'border-transparent hover:border-gray-200 hover:bg-gray-50'
                    } ${isEditing ? 'ring-2 ring-[#291960] border-[#291960]' : ''}`}
                  >
                    {/* Drag handle */}
                    {!isEditing && (
                      <div className={`mt-3 text-gray-300 ${aiField ? '' : 'opacity-0 group-hover:opacity-100'}`}>
                        <GripVertical className="w-5 h-5" />
                      </div>
                    )}

                    {/* Field content: inline editor or preview */}
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="space-y-3">
                          <div>
                            <Label className="text-xs text-gray-500">Label</Label>
                            <Input
                              value={editLabel}
                              onChange={e => setEditLabel(e.target.value)}
                              placeholder="Field label"
                              className="mt-1 h-9"
                              autoFocus
                            />
                          </div>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <Checkbox
                              checked={editRequired}
                              onCheckedChange={checked => setEditRequired(!!checked)}
                            />
                            <span className="text-sm text-gray-700">Required</span>
                          </label>
                          {field.type === 'checkbox' && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs text-gray-500">Options</Label>
                                <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={addEditOption}>
                                  <Plus className="w-3 h-3 mr-1" /> Add option
                                </Button>
                              </div>
                              <div className="space-y-1.5">
                                {editOptions.map((opt, optIdx) => (
                                  <div key={optIdx} className="flex items-center gap-2">
                                    <Input
                                      value={opt}
                                      onChange={e => updateEditOption(optIdx, e.target.value)}
                                      placeholder={`Option ${optIdx + 1}`}
                                      className="h-8 text-sm"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => removeEditOption(optIdx)}
                                      className="text-gray-400 hover:text-red-500 p-1"
                                      aria-label="Remove option"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {field.type === 'scale' && (
                            <p className="text-xs text-gray-500">Scale range: 1–5 (fixed)</p>
                          )}
                          <div className="flex gap-2 pt-1">
                            <Button type="button" size="sm" className="h-8" onClick={applyEdit}>
                              <Check className="w-3.5 h-3.5 mr-1" /> Done
                            </Button>
                            <Button type="button" size="sm" variant="outline" className="h-8" onClick={cancelEdit}>
                              <X className="w-3.5 h-3.5 mr-1" /> Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-sm font-medium text-gray-900">{field.label}</label>
                            {aiField && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                                <Sparkles className="w-2.5 h-2.5" /> AI Generated
                              </span>
                            )}
                          </div>
                          {/* Field preview */}
                          {field.type === 'textarea' ? (
                            <div className="w-full rounded-md border border-gray-300 bg-gray-100 h-16 p-2" />
                          ) : field.type === 'checkbox' && field.options && field.options.length > 0 ? (
                            <div className="space-y-1 mt-1">
                              {field.options.map((opt, i) => (
                                <div key={i} className="flex items-center gap-2 text-sm text-gray-500">
                                  <div className="w-4 h-4 border border-gray-300 rounded" />
                                  {opt || <span className="text-gray-400 italic">Empty option</span>}
                                </div>
                              ))}
                            </div>
                          ) : field.type === 'scale' ? (
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-gray-500">Scale (1–5)</span>
                              <div className="flex gap-1">
                                {[1, 2, 3, 4, 5].map(n => (
                                  <span key={n} className="w-7 h-7 rounded border border-gray-300 bg-gray-50 flex items-center justify-center text-xs text-gray-600">
                                    {n}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="w-full rounded-md border border-gray-300 bg-gray-100 h-10 p-2" />
                          )}
                        </>
                      )}
                    </div>

                    {/* Field actions (when not editing) */}
                    {!isEditing && (
                      <div className={`flex items-center gap-2 mt-7 ${aiField ? '' : 'opacity-0 group-hover:opacity-100'} transition-opacity`}>
                        <span className="text-xs px-2 py-1 bg-gray-100 rounded text-gray-500 border border-gray-200">
                          {FIELD_TYPES.find(t => t.value === field.type)?.label || field.type}
                        </span>
                        {field.required && (
                          <span className="text-xs px-2 py-1 bg-blue-50 text-blue-600 rounded border border-blue-100">
                            Required
                          </span>
                        )}
                        <button
                          type="button"
                          className="text-gray-400 hover:text-gray-600"
                          onClick={() => startEditingField(idx)}
                          aria-label="Edit field"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          className="text-gray-400 hover:text-red-500"
                          onClick={() => deleteField(idx)}
                          aria-label="Delete field"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <div className="flex flex-col -space-y-1">
                          <button
                            type="button"
                            className="text-gray-400 hover:text-gray-600 disabled:opacity-30"
                            onClick={() => moveField(idx, 'up')}
                            disabled={idx === 0}
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            className="text-gray-400 hover:text-gray-600 disabled:opacity-30"
                            onClick={() => moveField(idx, 'down')}
                            disabled={idx === form.schema.fields.length - 1}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Add Field inline */}
              {showAddField && (
                <div className="p-4 border-2 border-dashed border-indigo-300 rounded-lg space-y-3 bg-indigo-50/30">
                  <div>
                    <Label className="text-xs">Field Label</Label>
                    <Input
                      value={newFieldLabel}
                      onChange={(e) => setNewFieldLabel(e.target.value)}
                      placeholder="Enter question or field label"
                      className="h-9"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <Label className="text-xs">Type</Label>
                      <Select value={newFieldType} onValueChange={setNewFieldType}>
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FIELD_TYPES.map(t => (
                            <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer mt-5">
                      <Checkbox
                        checked={newFieldRequired}
                        onCheckedChange={(checked) => setNewFieldRequired(!!checked)}
                      />
                      <span className="text-xs">Required</span>
                    </label>
                  </div>
                  {newFieldType === 'checkbox' && (
                    <div>
                      <Label className="text-xs">Options (comma-separated)</Label>
                      <Input
                        value={newFieldOptions}
                        onChange={(e) => setNewFieldOptions(e.target.value)}
                        placeholder="Option 1, Option 2, Option 3"
                        className="h-9"
                      />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button size="sm" onClick={addField} disabled={!newFieldLabel.trim()}>
                      Add Field
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setShowAddField(false)
                        setNewFieldLabel('')
                        setNewFieldOptions('')
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="lg:col-span-4 space-y-6">
          {/* Job Details */}
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Job Details</h3>
            <div className="space-y-4">
              <div>
                <p className="text-xs text-gray-500 uppercase font-semibold">Job Title</p>
                <p className="text-sm font-medium text-gray-900">{form.job_title}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500 uppercase font-semibold">Department</p>
                <p className="text-sm font-medium text-gray-900">{form.department}</p>
              </div>
              {form.hiring_manager && (
                <div>
                  <p className="text-xs text-gray-500 uppercase font-semibold">Hiring Manager</p>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">
                      {form.hiring_manager.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <p className="text-sm font-medium text-gray-900">{form.hiring_manager}</p>
                  </div>
                </div>
              )}
              <div className="pt-4 border-t border-gray-200">
                <Link
                  href={form.requisition_id ? `/dashboard/requisitions/${form.requisition_id}` : '/dashboard'}
                  className="w-full flex items-center justify-center gap-2 text-sm text-[#291960] hover:text-[#1a1040] font-medium"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  See or Edit Job Details
                </Link>
              </div>
            </div>
          </div>

          {/* Publish CTA */}
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-6 sticky top-24">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              {form.is_published ? 'Form Published' : 'Ready to Publish?'}
            </h3>
            <p className="text-sm text-gray-500 mb-6">
              {form.is_published
                ? 'Your form is live. Candidates can apply using the published link.'
                : 'Once published, you will receive a shareable link to distribute to candidates.'}
            </p>
            <div className="flex flex-col gap-3">
              {!form.is_published && (
                <Button
                  className="w-full bg-[#291960] hover:bg-[#1a1040] text-white shadow-lg shadow-indigo-500/30"
                  onClick={handlePublish}
                  disabled={publishing || saving}
                >
                  {publishing ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Rocket className="w-4 h-4 mr-2" />
                  )}
                  Approve & Publish Form
                </Button>
              )}
              <Button
                variant="outline"
                className="w-full"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Eye className="w-4 h-4 mr-2" />
                )}
                {form.is_published ? 'Save Changes' : 'Save Draft'}
              </Button>
              <Link href="/dashboard">
                <Button variant="ghost" className="w-full text-gray-500">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back to Dashboard
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Step dots */}
      <div className="flex justify-center mt-8 gap-2">
        <div className="w-2.5 h-2.5 rounded-full bg-gray-300" />
        <div className="w-2.5 h-2.5 rounded-full bg-[#291960]" />
        <div className="w-2.5 h-2.5 rounded-full bg-gray-300" />
      </div>
    </div>
  )
}
