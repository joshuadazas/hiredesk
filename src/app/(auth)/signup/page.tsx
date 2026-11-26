'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { ArrowRight, Check, Briefcase, Shield } from 'lucide-react'

type Step = 'email' | 'fullName' | 'password' | 'role' | 'complete'

interface FormData {
  email: string
  fullName: string
  password: string
  role: 'hiring_manager' | 'people_ops_admin' | ''
}

export default function SignUpPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('email')
  const [formData, setFormData] = useState<FormData>({
    email: '',
    fullName: '',
    password: '',
    role: '',
  })
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward')
  const inputRef = useRef<HTMLInputElement>(null)

  const steps: Step[] = ['email', 'fullName', 'password', 'role']
  const currentStepIndex = steps.indexOf(step)
  const progress = step === 'complete' ? 100 : ((currentStepIndex + 1) / steps.length) * 100

  useEffect(() => {
    // Focus input when step changes
    if (inputRef.current && step !== 'role' && step !== 'complete') {
      // Wait for transition to complete (500ms) before focusing
      setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true })
      }, 550)
    }
  }, [step])

  const validateStep = (): boolean => {
    setError('')
    switch (step) {
      case 'email':
        if (!formData.email) {
          setError('Please enter your email')
          return false
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
          setError('Please enter a valid email address')
          return false
        }
        return true
      case 'fullName':
        if (!formData.fullName.trim()) {
          setError('Please enter your name')
          return false
        }
        return true
      case 'password':
        if (!formData.password) {
          setError('Please enter a password')
          return false
        }
        if (formData.password.length < 6) {
          setError('Password must be at least 6 characters')
          return false
        }
        return true
      case 'role':
        if (!formData.role) {
          setError('Please select your role')
          return false
        }
        return true
      default:
        return true
    }
  }

  const nextStep = () => {
    if (!validateStep()) return
    setDirection('forward')

    const nextIndex = currentStepIndex + 1
    if (nextIndex < steps.length) {
      setStep(steps[nextIndex])
    } else if (step === 'role') {
      handleSubmit()
    }
  }

  const prevStep = () => {
    setDirection('backward')
    setError('')
    const prevIndex = currentStepIndex - 1
    if (prevIndex >= 0) {
      setStep(steps[prevIndex])
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      nextStep()
    }
  }

  const handleSubmit = async () => {
    setIsLoading(true)
    setError('')

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email,
          password: formData.password,
          fullName: formData.fullName,
          role: formData.role,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || 'Something went wrong')
        setIsLoading(false)
        return
      }

      // If sign up returns a session (email confirmation disabled), make sure the
      // browser Supabase client is hydrated with it to avoid auth loading loops.
      const session = data?.session
      if (session?.access_token && session?.refresh_token) {
        const supabase = createClient()
        const { error: setSessionError } = await supabase.auth.setSession({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
        })
        if (setSessionError) {
          console.error('Error setting session on client after signup:', setSessionError)
        }
      }

      setStep('complete')
    } catch (err) {
      setError('Network error. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const selectRole = (role: 'hiring_manager' | 'people_ops_admin') => {
    setFormData({ ...formData, role })
    setError('')
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Progress bar */}
      <div className="fixed top-0 left-0 right-0 h-1 bg-muted z-50">
        <div
          className="h-full bg-primary transition-all duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Header */}
      <header className="p-6 flex justify-between items-center">
        <Link href="/" className="text-xl font-semibold">
          HireDesk
        </Link>
        <Link href="/signin" className="text-sm text-muted-foreground hover:text-foreground">
          Already have an account? Sign in
        </Link>
      </header>

      {/* Main content */}
      <main className="flex-1 flex items-center justify-center px-6">
        <div className="w-full max-w-xl">
          {/* Step container with transitions */}
          <div className="relative overflow-hidden">
            {/* Email Step */}
            <div
              className={cn(
                'transition-all duration-500 ease-out w-full',
                step === 'email'
                  ? 'opacity-100 translate-x-0'
                  : currentStepIndex > 0
                  ? 'opacity-0 -translate-x-full absolute inset-0 pointer-events-none'
                  : 'opacity-0 translate-x-full absolute inset-0 pointer-events-none'
              )}
            >
              <div className="space-y-6">
                <div>
                  <span className="text-sm text-muted-foreground">Step 1 of 4</span>
                  <h1 className="text-3xl md:text-4xl font-medium mt-2">
                    What&apos;s your email?
                  </h1>
                  <p className="text-muted-foreground mt-2">
                    We&apos;ll use this to create your account
                  </p>
                </div>
                <Input
                  ref={inputRef}
                  type="email"
                  placeholder="name@company.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  onKeyDown={handleKeyDown}
                  className="text-lg h-14 px-4"
                  autoFocus
                />
                {error && <p className="text-destructive text-sm">{error}</p>}
                <Button onClick={nextStep} size="lg" className="gap-2">
                  Continue <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Full Name Step */}
            <div
              className={cn(
                'transition-all duration-500 ease-out w-full',
                step === 'fullName'
                  ? 'opacity-100 translate-x-0'
                  : currentStepIndex > 1
                  ? 'opacity-0 -translate-x-full absolute inset-0 pointer-events-none'
                  : 'opacity-0 translate-x-full absolute inset-0 pointer-events-none'
              )}
            >
              <div className="space-y-6">
                <div>
                  <span className="text-sm text-muted-foreground">Step 2 of 4</span>
                  <h1 className="text-3xl md:text-4xl font-medium mt-2">
                    What&apos;s your name?
                  </h1>
                  <p className="text-muted-foreground mt-2">
                    So we know what to call you
                  </p>
                </div>
                <Input
                  ref={step === 'fullName' ? inputRef : undefined}
                  type="text"
                  placeholder="Your full name"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  onKeyDown={handleKeyDown}
                  className="text-lg h-14 px-4"
                />
                {error && <p className="text-destructive text-sm">{error}</p>}
                <div className="flex gap-3">
                  <Button onClick={prevStep} variant="outline" size="lg">
                    Back
                  </Button>
                  <Button onClick={nextStep} size="lg" className="gap-2">
                    Continue <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Password Step */}
            <div
              className={cn(
                'transition-all duration-500 ease-out w-full',
                step === 'password'
                  ? 'opacity-100 translate-x-0'
                  : currentStepIndex > 2
                  ? 'opacity-0 -translate-x-full absolute inset-0 pointer-events-none'
                  : 'opacity-0 translate-x-full absolute inset-0 pointer-events-none'
              )}
            >
              <div className="space-y-6">
                <div>
                  <span className="text-sm text-muted-foreground">Step 3 of 4</span>
                  <h1 className="text-3xl md:text-4xl font-medium mt-2">
                    Create a password
                  </h1>
                  <p className="text-muted-foreground mt-2">
                    At least 6 characters
                  </p>
                </div>
                <Input
                  ref={step === 'password' ? inputRef : undefined}
                  type="password"
                  placeholder="Your password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  onKeyDown={handleKeyDown}
                  className="text-lg h-14 px-4"
                />
                {error && <p className="text-destructive text-sm">{error}</p>}
                <div className="flex gap-3">
                  <Button onClick={prevStep} variant="outline" size="lg">
                    Back
                  </Button>
                  <Button onClick={nextStep} size="lg" className="gap-2">
                    Continue <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Role Step */}
            <div
              className={cn(
                'transition-all duration-500 ease-out w-full',
                step === 'role'
                  ? 'opacity-100 translate-x-0'
                  : step === 'complete'
                  ? 'opacity-0 -translate-x-full absolute inset-0 pointer-events-none'
                  : 'opacity-0 translate-x-full absolute inset-0 pointer-events-none'
              )}
            >
              <div className="space-y-6">
                <div>
                  <span className="text-sm text-muted-foreground">Step 4 of 4</span>
                  <h1 className="text-3xl md:text-4xl font-medium mt-2">
                    What&apos;s your role?
                  </h1>
                  <p className="text-muted-foreground mt-2">
                    This determines what you can do in HireDesk
                  </p>
                </div>

                <div className="space-y-3">
                  {/* Hiring Manager Option */}
                  <button
                    type="button"
                    onClick={() => selectRole('hiring_manager')}
                    className={cn(
                      'w-full p-6 rounded-xl border-2 text-left transition-all',
                      'hover:border-primary/50 hover:bg-muted/50',
                      formData.role === 'hiring_manager'
                        ? 'border-primary bg-primary/5'
                        : 'border-border'
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <div className={cn(
                        'p-3 rounded-lg',
                        formData.role === 'hiring_manager' ? 'bg-primary/10' : 'bg-muted'
                      )}>
                        <Briefcase className={cn(
                          'w-6 h-6',
                          formData.role === 'hiring_manager' ? 'text-primary' : 'text-muted-foreground'
                        )} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-lg">Hiring Manager</h3>
                          {formData.role === 'hiring_manager' && (
                            <Check className="w-5 h-5 text-primary" />
                          )}
                        </div>
                        <p className="text-muted-foreground mt-1">
                          Create job postings, manage your forms, and view applicants for your positions
                        </p>
                      </div>
                    </div>
                  </button>

                  {/* People Ops Admin Option */}
                  <button
                    type="button"
                    onClick={() => selectRole('people_ops_admin')}
                    className={cn(
                      'w-full p-6 rounded-xl border-2 text-left transition-all',
                      'hover:border-primary/50 hover:bg-muted/50',
                      formData.role === 'people_ops_admin'
                        ? 'border-primary bg-primary/5'
                        : 'border-border'
                    )}
                  >
                    <div className="flex items-start gap-4">
                      <div className={cn(
                        'p-3 rounded-lg',
                        formData.role === 'people_ops_admin' ? 'bg-primary/10' : 'bg-muted'
                      )}>
                        <Shield className={cn(
                          'w-6 h-6',
                          formData.role === 'people_ops_admin' ? 'text-primary' : 'text-muted-foreground'
                        )} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-lg">People Ops Admin</h3>
                          {formData.role === 'people_ops_admin' && (
                            <Check className="w-5 h-5 text-primary" />
                          )}
                        </div>
                        <p className="text-muted-foreground mt-1">
                          Full access: manage all job postings, publish any form, and view all applications
                        </p>
                      </div>
                    </div>
                  </button>
                </div>

                {error && <p className="text-destructive text-sm">{error}</p>}

                <div className="flex gap-3">
                  <Button onClick={prevStep} variant="outline" size="lg">
                    Back
                  </Button>
                  <Button
                    onClick={nextStep}
                    size="lg"
                    className="gap-2"
                    disabled={!formData.role || isLoading}
                  >
                    {isLoading ? 'Creating account...' : 'Create account'}
                    {!isLoading && <ArrowRight className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
            </div>

            {/* Complete Step */}
            <div
              className={cn(
                'transition-all duration-500 ease-out w-full',
                step === 'complete'
                  ? 'opacity-100 translate-x-0'
                  : 'opacity-0 translate-x-full absolute inset-0 pointer-events-none'
              )}
            >
              <div className="text-center space-y-6">
                <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto">
                  <Check className="w-10 h-10 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <h1 className="text-3xl md:text-4xl font-medium">
                    Welcome to HireDesk!
                  </h1>
                  <p className="text-muted-foreground mt-2">
                    Your account has been created successfully
                  </p>
                </div>
                <Button
                  onClick={() => router.push('/dashboard')}
                  size="lg"
                  className="gap-2"
                >
                  Go to Dashboard <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* Keyboard hint */}
          {step !== 'complete' && step !== 'role' && (
            <p className="text-sm text-muted-foreground mt-8">
              Press <kbd className="px-2 py-1 bg-muted rounded text-xs font-mono">Enter</kbd> to continue
            </p>
          )}
        </div>
      </main>

      <footer className="p-6 text-center text-sm text-muted-foreground">
        <Link href="/privacy" className="underline-offset-4 hover:underline hover:text-foreground">
          Privacy
        </Link>
      </footer>
    </div>
  )
}
