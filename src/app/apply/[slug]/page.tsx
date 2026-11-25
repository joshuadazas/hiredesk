'use client'

import { useState, useEffect, use } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import type { FormField, FormSchemaData } from '@/types/database'

interface FormData {
  id: string
  job_title: string
  department: string
  slug: string
  schema: FormSchemaData
}

export default function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const [form, setForm] = useState<FormData | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [responses, setResponses] = useState<Record<string, unknown>>({})
  const [privacyAccepted, setPrivacyAccepted] = useState(false)

  useEffect(() => {
    async function fetchForm() {
      try {
        const res = await fetch(`/api/public/forms/${slug}`)
        const data = await res.json()

        if (data.error) {
          setError(data.error)
        } else {
          setForm(data.form)
          // Initialize responses with empty values
          const initial: Record<string, unknown> = {}
          data.form.schema.fields.forEach((field: FormField) => {
            if (field.type === 'checkbox') {
              initial[field.id] = []
            } else if (field.type === 'scale') {
              initial[field.id] = 3
            } else if (field.type === 'salary') {
              initial[field.id] = ''  // Initialize as empty string for salary
            } else {
              initial[field.id] = ''
            }
          })
          setResponses(initial)
        }
      } catch (err) {
        console.error('Error:', err)
        setError('Failed to load application form')
      } finally {
        setLoading(false)
      }
    }

    fetchForm()
  }, [slug])

  const validateLinkedIn = (url: string): boolean => {
    if (!url) return false
    const trimmed = url.trim().toLowerCase()
    return trimmed.includes('linkedin.com') || trimmed.includes('linkedin.')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validate privacy checkbox acceptance
    if (!privacyAccepted) {
      setError('You must accept the data privacy policy to submit your application')
      return
    }

    // Validate LinkedIn field if present and required
    const linkedInField = form?.schema.fields.find(
      f => f.label.toLowerCase().includes('linkedin')
    )
    if (linkedInField && linkedInField.required) {
      const linkedInValue = responses[linkedInField.id] as string
      if (!validateLinkedIn(linkedInValue)) {
        setError('Please provide a valid LinkedIn profile URL (must contain linkedin.com)')
        return
      }
    }

    setSubmitting(true)

    try {
      // Find email and name fields
      const emailField = form?.schema.fields.find(f => f.type === 'email')
      const nameField = form?.schema.fields.find(f => f.type === 'text' && f.label.toLowerCase().includes('name'))

      // Add privacy acceptance to responses
      const privacyDisclosureText = "I hereby authorize Ontop and its affiliated entities to collect, store, use, transfer, and process my personal data for the process of hiring. This means I authorize the international transfer of my personal data to jurisdictions where Ontop or its affiliates operate, in accordance with applicable data protection laws and Ontop's Privacy Policy. I understand that I may exercise my rights to access, rectify, update, or delete my data, and to revoke this authorization at any time, in accordance with Ontop's Data Processing Policy through our designated channel: https://ontop.privacy.saymine.io/Ontop-privacy."

      const responsesWithPrivacy = {
        ...responses,
        privacy_acceptance: {
          disclosure_text: privacyDisclosureText,
          accepted: true,
          acceptance_date: new Date().toISOString()
        }
      }

      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form_schema_id: form?.id,
          applicant_email: emailField ? responses[emailField.id] : '',
          applicant_name: nameField ? responses[nameField.id] : '',
          responses: responsesWithPrivacy
        })
      })

      const data = await res.json()

      if (data.error) {
        setError(data.error)
      } else {
        setSubmitted(true)
      }
    } catch (err) {
      console.error('Error:', err)
      setError('Failed to submit application')
    } finally {
      setSubmitting(false)
    }
  }

  const updateResponse = (fieldId: string, value: unknown) => {
    setResponses(prev => ({ ...prev, [fieldId]: value }))
  }

  const toggleCheckbox = (fieldId: string, option: string) => {
    setResponses(prev => {
      const current = (prev[fieldId] as string[]) || []
      if (current.includes(option)) {
        return { ...prev, [fieldId]: current.filter(o => o !== option) }
      } else {
        return { ...prev, [fieldId]: [...current, option] }
      }
    })
  }

  const renderField = (field: FormField) => {
    switch (field.type) {
      case 'text':
      case 'email':
      case 'tel':
        return (
          <Input
            type={field.type}
            value={(responses[field.id] as string) || ''}
            onChange={e => updateResponse(field.id, e.target.value)}
            required={field.required}
          />
        )

      case 'textarea':
        return (
          <div>
            <Textarea
              value={(responses[field.id] as string) || ''}
              onChange={e => updateResponse(field.id, e.target.value)}
              required={field.required}
              maxLength={field.maxLength}
              rows={4}
            />
            {field.maxLength && (
              <p className="text-xs text-gray-500 mt-1">
                {((responses[field.id] as string) || '').length} / {field.maxLength}
              </p>
            )}
          </div>
        )

      case 'checkbox':
        return (
          <div className="space-y-2">
            {field.options?.map(option => (
              <div key={option} className="flex items-center space-x-2">
                <Checkbox
                  id={`${field.id}-${option}`}
                  checked={((responses[field.id] as string[]) || []).includes(option)}
                  onCheckedChange={() => toggleCheckbox(field.id, option)}
                />
                <label
                  htmlFor={`${field.id}-${option}`}
                  className="text-sm cursor-pointer"
                >
                  {option}
                </label>
              </div>
            ))}
          </div>
        )

      case 'scale':
        const value = (responses[field.id] as number) || field.min || 1
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-500">
                {field.min || 1} - Beginner
              </span>
              <span className="text-sm text-gray-500">
                {field.max || 5} - Expert
              </span>
            </div>
            <div className="flex items-center gap-2">
              {Array.from({ length: (field.max || 5) - (field.min || 1) + 1 }, (_, i) => {
                const num = (field.min || 1) + i
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => updateResponse(field.id, num)}
                    className={`w-10 h-10 rounded-full border-2 transition-colors ${
                      value === num
                        ? 'bg-[#FF5A70] border-[#FF5A70] text-white'
                        : 'border-gray-300 hover:border-[#FF5A70]'
                    }`}
                  >
                    {num}
                  </button>
                )
              })}
            </div>
          </div>
        )

      case 'salary':
        return (
          <div className="space-y-1">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
              <Input
                type="number"
                value={(responses[field.id] as string) || ''}
                onChange={e => updateResponse(field.id, e.target.value)}
                required={field.required}
                placeholder="e.g., 4000"
                min={0}
                className="pl-7"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">/month</span>
            </div>
            <p className="text-xs text-gray-400">
              Enter your expected monthly compensation in USD
            </p>
          </div>
        )

      default:
        return null
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#291960] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    )
  }

  if (error && !form) {
    return (
      <div className="min-h-screen bg-[#291960] flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold mb-2">Form Not Found</h2>
            <p className="text-gray-600">{error}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#291960] flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h2 className="text-2xl font-semibold mb-2">Application Submitted!</h2>
            <p className="text-gray-600 mb-4">
              Thank you for applying to {form?.schema.job_title}.
            </p>
            <p className="text-sm text-gray-500">
              We review applications weekly. Expect to hear back within 5-7 days.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#291960] py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-2xl">{form?.schema.job_title}</CardTitle>
            <CardDescription>{form?.schema.department}</CardDescription>
          </CardHeader>
          <CardContent>
            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {form?.schema.fields.map((field, idx) => (
                <div key={field.id || idx} className="space-y-2">
                  <Label>
                    {field.label}
                    {field.required && <span className="text-red-500 ml-1">*</span>}
                  </Label>
                  {renderField(field)}
                </div>
              ))}

              {/* Privacy Checkbox */}
              <div className="border-t pt-6 mt-8">
                <div className="flex items-start space-x-3">
                  <Checkbox
                    id="privacy-checkbox"
                    checked={privacyAccepted}
                    onCheckedChange={(checked) => setPrivacyAccepted(checked === true)}
                    className="mt-1"
                  />
                  <label
                    htmlFor="privacy-checkbox"
                    className="text-sm text-gray-700 cursor-pointer leading-relaxed"
                  >
                    <span className="font-medium">Data Privacy Acknowledgement</span>
                    <span className="text-red-500 ml-1">*</span>
                    <p className="mt-2 text-gray-600">
                      I hereby authorize Ontop and its affiliated entities to collect, store, use, transfer,
                      and process my personal data for the process of hiring. This means I authorize the
                      international transfer of my personal data to jurisdictions where Ontop or its affiliates
                      operate, in accordance with applicable data protection laws and Ontop's{' '}
                      <a
                        href="https://ontop.privacy.saymine.io/Ontop-privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-600 hover:text-purple-700 underline"
                      >
                        Privacy Policy
                      </a>.
                    </p>
                    <p className="mt-2 text-gray-600">
                      I understand that I may exercise my rights to access, rectify, update, or delete my data,
                      and to revoke this authorization at any time, in accordance with Ontop's Data Processing
                      Policy through our designated channel:{' '}
                      <a
                        href="https://ontop.privacy.saymine.io/Ontop-privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-600 hover:text-purple-700 underline"
                      >
                        https://ontop.privacy.saymine.io/Ontop-privacy
                      </a>.
                    </p>
                  </label>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#291960] hover:bg-[#1a1040]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  'Submit Application'
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
