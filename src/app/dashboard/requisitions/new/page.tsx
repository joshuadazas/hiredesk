'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { StepIndicator } from '@/components/ui/step-indicator'
import {
  Loader2,
  Sparkles,
  Upload,
  ArrowRight,
  Info,
  User,
  LinkIcon,
} from 'lucide-react'
import { useAuth } from '@/lib/auth-context'

export default function NewRequisitionPage() {
  const router = useRouter()
  const { profile } = useAuth()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [extractingPdf, setExtractingPdf] = useState(false)

  const [formData, setFormData] = useState({
    title: '',
    department: '',
    hiring_manager: profile?.full_name || '',
    responsibilities: '',
    qualifications: '',
    salary_min: '',
    salary_max: '',
    booking_link: '',
  })

  const [touched, setTouched] = useState<Record<string, boolean>>({})

  const getFieldError = (field: string): string | null => {
    if (!touched[field]) return null
    const val = formData[field as keyof typeof formData]
    if (!val || (typeof val === 'string' && !val.trim())) {
      const labels: Record<string, string> = {
        title: 'Job Title',
        department: 'Department',
        hiring_manager: 'Hiring Manager',
        responsibilities: "What you'll do",
        qualifications: 'What you need',
        salary_min: 'Minimum Salary',
        salary_max: 'Maximum Salary',
        booking_link: 'Interview Booking Link',
      }
      return `${labels[field]} is required`
    }
    if (field === 'salary_max' && formData.salary_min && formData.salary_max) {
      if (parseInt(formData.salary_min) > parseInt(formData.salary_max)) {
        return 'Maximum must be greater than minimum'
      }
    }
    return null
  }

  const jdText = [
    formData.responsibilities.trim() ? `What you'll do\n\n${formData.responsibilities.trim()}` : '',
    formData.qualifications.trim() ? `What you need\n\n${formData.qualifications.trim()}` : '',
  ].filter(Boolean).join('\n\n')
  const isFormValid =
    formData.title.trim() !== '' &&
    formData.department.trim() !== '' &&
    formData.hiring_manager.trim() !== '' &&
    formData.responsibilities.trim() !== '' &&
    formData.qualifications.trim() !== '' &&
    formData.salary_min.trim() !== '' &&
    formData.salary_max.trim() !== '' &&
    parseInt(formData.salary_min) <= parseInt(formData.salary_max) &&
    formData.booking_link.trim() !== ''

  const handleBlur = (field: string) => {
    setTouched(prev => ({ ...prev, [field]: true }))
  }

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPdfFile(file)
    setExtractingPdf(true)

    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/extract-pdf', { method: 'POST', body: fd })
      const data = await res.json()
      if (data.text) {
        setFormData(prev => ({ ...prev, responsibilities: data.text, qualifications: '' }))
      }
    } catch (error) {
      console.error('PDF extraction error:', error)
    } finally {
      setExtractingPdf(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isFormValid) return

    setLoading(true)
    setGenerating(true)

    try {
      // Create requisition
      const reqRes = await fetch('/api/requisitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formData.title,
          department: formData.department,
          hiring_manager: formData.hiring_manager,
          jd_text: jdText,
          salary_min: formData.salary_min,
          salary_max: formData.salary_max,
          booking_link: formData.booking_link || null,
        })
      })

      const reqData = await reqRes.json()
      if (reqData.error) throw new Error(reqData.error)

      const requisitionId = reqData.requisition.id

      // Generate form
      const genRes = await fetch('/api/generate-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jdText,
          jobTitle: formData.title,
        })
      })

      const genData = await genRes.json()
      if (genData.error) throw new Error(genData.error)

      // Save form schema
      const saveRes = await fetch('/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requisition_id: requisitionId,
          schema: genData.schema,
        })
      })

      const saveData = await saveRes.json()
      if (saveData.error) throw new Error(saveData.error)

      // Navigate to review step
      router.push(`/dashboard/forms/${saveData.form.id}/edit`)
    } catch (error) {
      console.error('Error:', error)
      alert(error instanceof Error ? error.message : 'An error occurred')
    } finally {
      setLoading(false)
      setGenerating(false)
    }
  }

  const steps = [
    { label: 'Create', status: 'active' as const },
    { label: 'Review', status: 'upcoming' as const },
    { label: 'Publish', status: 'upcoming' as const },
  ]

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
      {/* Step Indicator */}
      <div className="mb-10">
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
          <StepIndicator steps={steps} />
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-6 sm:p-8">
          {/* Quick Start Guide */}
          <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-8">
            <h3 className="text-sm font-semibold text-blue-800 mb-2 flex items-center gap-2">
              <Info className="w-4 h-4" />
              Quick Start Guide
            </h3>
            <ol className="list-decimal list-inside text-sm text-blue-700 space-y-1 ml-1">
              <li><span className="font-medium">Fill in the form</span> below with job details (paste text or upload PDF).</li>
              <li>The AI will automatically generate application questions based on your description.</li>
            </ol>
          </div>

          <form onSubmit={handleSubmit} className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Left Column */}
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <Label htmlFor="job-title">
                    Job Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="job-title"
                    value={formData.title}
                    onChange={e => setFormData(prev => ({ ...prev, title: e.target.value }))}
                    onBlur={() => handleBlur('title')}
                    placeholder="e.g. Senior Software Engineer"
                    className={`mt-1 ${getFieldError('title') ? 'border-red-500' : ''}`}
                  />
                  {getFieldError('title') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('title')}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="department">
                    Department <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="department"
                    value={formData.department}
                    onChange={e => setFormData(prev => ({ ...prev, department: e.target.value }))}
                    onBlur={() => handleBlur('department')}
                    placeholder="e.g. Engineering"
                    className={`mt-1 ${getFieldError('department') ? 'border-red-500' : ''}`}
                  />
                  {getFieldError('department') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('department')}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="hiring-manager">
                    Hiring Manager <span className="text-red-500">*</span>
                  </Label>
                  <div className="mt-1 relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <User className="w-4 h-4 text-gray-400" />
                    </div>
                    <Input
                      id="hiring-manager"
                      value={formData.hiring_manager}
                      onChange={e => setFormData(prev => ({ ...prev, hiring_manager: e.target.value }))}
                      onBlur={() => handleBlur('hiring_manager')}
                      placeholder="Search for manager..."
                      className={`pl-10 ${getFieldError('hiring_manager') ? 'border-red-500' : ''}`}
                    />
                  </div>
                  {getFieldError('hiring_manager') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('hiring_manager')}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="booking-link">
                    Interview Booking Link <span className="text-red-500">*</span>
                  </Label>
                  <div className="mt-1 relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <LinkIcon className="w-4 h-4 text-gray-400" />
                    </div>
                    <Input
                      id="booking-link"
                      type="url"
                      value={formData.booking_link}
                      onChange={e => setFormData(prev => ({ ...prev, booking_link: e.target.value }))}
                      onBlur={() => handleBlur('booking_link')}
                      placeholder="https://calendly.com/hiring-manager/interview"
                      className={`pl-10 ${getFieldError('booking_link') ? 'border-red-500' : ''}`}
                    />
                  </div>
                  {getFieldError('booking_link') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('booking_link')}</p>
                  )}
                </div>

                {/* Salary Range */}
                <div className="space-y-2">
                  <Label>Expected Budget Range (Monthly USD) <span className="text-red-500">*</span></Label>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="salary_min" className="text-xs text-gray-500">Minimum</Label>
                      <div className="relative mt-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">$</span>
                        <Input
                          id="salary_min"
                          type="number"
                          value={formData.salary_min}
                          onChange={e => setFormData(prev => ({ ...prev, salary_min: e.target.value }))}
                          onBlur={() => handleBlur('salary_min')}
                          placeholder="3000"
                          min={0}
                          className={`pl-7 ${getFieldError('salary_min') ? 'border-red-500' : ''}`}
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="salary_max" className="text-xs text-gray-500">Maximum</Label>
                      <div className="relative mt-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">$</span>
                        <Input
                          id="salary_max"
                          type="number"
                          value={formData.salary_max}
                          onChange={e => setFormData(prev => ({ ...prev, salary_max: e.target.value }))}
                          onBlur={() => handleBlur('salary_max')}
                          placeholder="5000"
                          min={0}
                          className={`pl-7 ${getFieldError('salary_max') ? 'border-red-500' : ''}`}
                        />
                      </div>
                      {getFieldError('salary_max') && (
                        <p className="text-red-500 text-xs mt-1">{getFieldError('salary_max')}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* PDF Upload */}
                <div className="pt-4 border-t border-gray-200">
                  <Label className="mb-2 block">Upload Job Description PDF (optional)</Label>
                  <div
                    className="flex justify-center px-6 pt-5 pb-6 border-2 border-gray-300 border-dashed rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <div className="space-y-1 text-center">
                      {extractingPdf ? (
                        <Loader2 className="mx-auto h-10 w-10 text-gray-400 animate-spin" />
                      ) : (
                        <Upload className="mx-auto h-10 w-10 text-gray-400" />
                      )}
                      <div className="flex text-sm text-gray-500">
                        <span className="font-medium text-[#291960]">Upload a file</span>
                        <p className="pl-1">or drag and drop</p>
                      </div>
                      <p className="text-xs text-gray-400">
                        {pdfFile ? pdfFile.name : 'PDF up to 10MB'}
                      </p>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={handlePdfUpload}
                  />
                </div>
              </div>

              {/* Right Column - Job Description (two sections) */}
              <div className="lg:col-span-7 flex flex-col space-y-6">
                <div className="flex-1 flex flex-col min-h-0">
                  <Label htmlFor="responsibilities" className="mb-1">
                    What you'll do <span className="text-red-500">*</span>
                  </Label>
                  <p className="text-xs text-gray-500 mb-2">
                    Describe day-to-day responsibilities, tasks, and expected behaviors.
                  </p>
                  <Textarea
                    id="responsibilities"
                    value={formData.responsibilities}
                    onChange={e => setFormData(prev => ({ ...prev, responsibilities: e.target.value }))}
                    onBlur={() => handleBlur('responsibilities')}
                    placeholder={"e.g. Lead technical discussions and code reviews\nDesign and implement scalable solutions\nMentor junior developers"}
                    className={`min-h-[180px] resize-y font-mono text-sm leading-relaxed ${getFieldError('responsibilities') ? 'border-red-500' : ''}`}
                  />
                  {getFieldError('responsibilities') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('responsibilities')}</p>
                  )}
                </div>
                <div className="flex-1 flex flex-col min-h-0">
                  <Label htmlFor="qualifications" className="mb-1">
                    What you need <span className="text-red-500">*</span>
                  </Label>
                  <p className="text-xs text-gray-500 mb-2">
                    List required credentials, experience, skills, and qualifications.
                  </p>
                  <div className="relative flex-grow">
                    <Textarea
                      id="qualifications"
                      value={formData.qualifications}
                      onChange={e => setFormData(prev => ({ ...prev, qualifications: e.target.value }))}
                      onBlur={() => handleBlur('qualifications')}
                      placeholder={"e.g. 5+ years of software engineering experience\nStrong proficiency in TypeScript and React\nExperience with cloud platforms (AWS/GCP)"}
                      className={`min-h-[180px] resize-y font-mono text-sm leading-relaxed ${getFieldError('qualifications') ? 'border-red-500' : ''}`}
                    />
                    <button
                      type="button"
                      className="absolute bottom-4 right-4 inline-flex items-center px-3 py-1.5 border border-transparent shadow-sm text-xs font-medium rounded-full text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 transition-all opacity-60 hover:opacity-100"
                      onClick={() => {/* TODO: AI expand - requires endpoint */}}
                      title="Expand with AI (coming soon)"
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                      Expand with AI
                    </button>
                  </div>
                  {getFieldError('qualifications') && (
                    <p className="text-red-500 text-xs mt-1">{getFieldError('qualifications')}</p>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Footer Bar */}
        <div className="bg-slate-50 px-6 py-4 sm:px-8 flex items-center justify-between border-t border-gray-200">
          <div className="flex items-center space-x-1.5">
            <div className="w-2 h-2 rounded-full bg-[#291960]" />
            <div className="w-2 h-2 rounded-full bg-gray-300" />
            <div className="w-2 h-2 rounded-full bg-gray-300" />
          </div>
          <div className="flex space-x-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/dashboard')}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={loading || generating || !isFormValid}
              className="bg-[#291960] hover:bg-[#1a1040] text-white"
            >
              {loading || generating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {generating ? 'Generating Form...' : 'Creating...'}
                </>
              ) : (
                <>
                  Next: Generate Form
                  <ArrowRight className="w-4 h-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
