'use client'

import { Check } from 'lucide-react'

interface Step {
  label: string
  status: 'completed' | 'active' | 'upcoming'
}

interface StepIndicatorProps {
  steps: Step[]
}

export function StepIndicator({ steps }: StepIndicatorProps) {
  return (
    <div className="flex items-center justify-center w-full max-w-2xl mx-auto">
      {steps.map((step, idx) => (
        <div key={step.label} className="flex items-center flex-1 last:flex-initial">
          {/* Step circle + label */}
          <div className="flex flex-col items-center gap-2 relative z-10">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shadow-sm ${
                step.status === 'completed'
                  ? 'bg-[#4F46E5] text-white'
                  : step.status === 'active'
                  ? 'bg-[#4F46E5] text-white ring-4 ring-indigo-50'
                  : 'bg-white border-2 border-gray-300 text-gray-400'
              }`}
            >
              {step.status === 'completed' ? (
                <Check className="w-4 h-4" />
              ) : (
                idx + 1
              )}
            </div>
            <span
              className={`text-xs font-medium ${
                step.status === 'completed'
                  ? 'text-green-600'
                  : step.status === 'active'
                  ? 'text-[#4F46E5] font-semibold'
                  : 'text-gray-400'
              }`}
            >
              {step.label}
            </span>
          </div>

          {/* Connector line */}
          {idx < steps.length - 1 && (
            <div
              className={`flex-1 h-0.5 mx-4 ${
                step.status === 'completed' ? 'bg-[#4F46E5]' : 'bg-gray-200'
              }`}
            />
          )}
        </div>
      ))}
    </div>
  )
}
