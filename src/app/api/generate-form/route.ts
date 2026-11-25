import { NextRequest, NextResponse } from 'next/server'
import { generateObject } from 'ai'
import { openai } from '@ai-sdk/openai'
import { FormSchemaDataSchema, type FormSchemaData, type FormFieldData } from '@/lib/ai/schemas'

export async function POST(request: NextRequest) {
  try {
    const { jdText, jobTitle } = await request.json()

    if (!jdText || !jobTitle) {
      return NextResponse.json(
        { error: 'Job description text and title are required' },
        { status: 400 }
      )
    }

    const { object: schema } = await generateObject({
      model: openai('gpt-4o'),
      schema: FormSchemaDataSchema,
      system: `You are a recruitment form generation expert.
Generate application forms that capture candidate qualifications effectively.
Always include these contact fields first (all required): Full Name, Email, Phone, LinkedIn Profile URL.
Then add 3-5 behavioral questions derived from the job requirements.
Include a skills checkbox for 5-8 key skills from the JD.
Add 4-6 tool/software proficiency scale ratings (1-5) for tools mentioned in the JD.

IMPORTANT: You MUST include a "Salary Expectation" field with the following exact specification:
{
  "id": "salary_expectation",
  "type": "salary",
  "label": "Salary Expectation (Monthly USD)",
  "required": true
}
This field should be placed after contact information fields but before behavioral/open-ended questions.`,
      prompt: `Generate an application form for: ${jobTitle}

Job Description:
${jdText}

Requirements:
- LinkedIn Profile URL field MUST be required
- Salary Expectation field MUST be included and required (type: salary)
- Extract behavioral questions from actual job requirements (scenario-based: "Walk me through how you'd handle...")
- Include only skills and tools explicitly mentioned in the JD
- Each field needs a unique id (field_1, field_2, field_3, etc.)
- Make questions specific and relevant to this role`,
      temperature: 0.7,
    })

    // Post-processing: Ensure LinkedIn is required, salary field exists, and maxLength is enforced
    let processedSchema = ensureLinkedInRequired(schema)
    processedSchema = ensureSalaryField(processedSchema)
    processedSchema = enforceMaxLength(processedSchema)

    return NextResponse.json({ schema: processedSchema })
  } catch (error) {
    console.error('Form generation error:', error)

    // Handle AI SDK specific errors
    if (error instanceof Error) {
      console.error('Error name:', error.name)
      console.error('Error message:', error.message)

      if (error.name === 'AI_NoObjectGeneratedError') {
        return NextResponse.json(
          { error: 'AI could not generate a valid form schema. Please try again.' },
          { status: 422 }
        )
      }
      if (error.name === 'AI_APICallError') {
        return NextResponse.json(
          { error: `Failed to connect to AI service: ${error.message}` },
          { status: 503 }
        )
      }

      // Return actual error for debugging
      return NextResponse.json(
        { error: `${error.name}: ${error.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to generate form schema' },
      { status: 500 }
    )
  }
}

function ensureLinkedInRequired(schema: FormSchemaData): FormSchemaData {
  const fields = schema.fields.map(field => {
    if (field.label.toLowerCase().includes('linkedin')) {
      return { ...field, required: true }
    }
    return field
  })

  // Add LinkedIn field if missing
  const hasLinkedIn = fields.some(f =>
    f.label.toLowerCase().includes('linkedin')
  )

  if (!hasLinkedIn) {
    // Find position after phone/contact fields
    const contactFieldIndex = fields.findIndex(f =>
      f.type === 'tel' || f.label.toLowerCase().includes('phone')
    )
    const insertIndex = contactFieldIndex >= 0 ? contactFieldIndex + 1 : 3

    // Generate a unique id
    const existingIds = fields.map(f => {
      const match = f.id.match(/field_(\d+)/)
      return match ? parseInt(match[1], 10) : 0
    })
    const maxId = Math.max(0, ...existingIds)

    const linkedInField = {
      id: `field_${maxId + 1}`,
      type: 'text' as const,
      label: 'LinkedIn Profile URL',
      required: true,
      maxLength: null,
      options: null,
      min: null,
      max: null,
    }

    fields.splice(insertIndex, 0, linkedInField)
  }

  return { ...schema, fields }
}

function ensureSalaryField(schema: FormSchemaData): FormSchemaData {
  const fields = [...schema.fields]

  // Find salary field in form
  const salaryFieldIndex = fields.findIndex(
    (f: FormFieldData) => f.type === 'salary' || f.label.toLowerCase().includes('salary expectation')
  )

  if (salaryFieldIndex === -1) {
    // Generate a unique id
    const existingIds = fields.map(f => {
      const match = f.id.match(/field_(\d+)/)
      return match ? parseInt(match[1], 10) : 0
    })
    const maxId = Math.max(0, ...existingIds)

    // Add salary field after contact fields (around position 4-5)
    const insertIndex = Math.min(4, fields.length)
    fields.splice(insertIndex, 0, {
      id: `field_${maxId + 1}`,
      type: 'salary',
      label: 'Salary Expectation (Monthly USD)',
      required: true,
      maxLength: null,
      options: null,
      min: null,
      max: null,
    })
  } else {
    // Ensure existing field is required and has correct type
    fields[salaryFieldIndex] = {
      ...fields[salaryFieldIndex],
      required: true,
      type: 'salary',
    }
  }

  return { ...schema, fields }
}

function enforceMaxLength(schema: FormSchemaData): FormSchemaData {
  const fields = schema.fields.map(field => {
    // Set maxLength to 1000 for textarea fields
    if (field.type === 'textarea') {
      return { ...field, maxLength: 1000 }
    }
    return field
  })
  return { ...schema, fields }
}
