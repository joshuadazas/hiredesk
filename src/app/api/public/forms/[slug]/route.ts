import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { getOpenFormBySlug } from '@/lib/forms/open-form'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const supabase = createAdminClient()

    const result = await getOpenFormBySlug(supabase, slug)

    if (!result.ok) {
      if (result.reason === 'closed') {
        return NextResponse.json(
          { error: 'This position is no longer accepting applications', closed: true },
          { status: 410 }
        )
      }
      return NextResponse.json({ error: 'Form not found' }, { status: 404 })
    }

    const form = {
      id: result.formSchema.id,
      slug: result.formSchema.slug,
      job_title: result.job_title,
      department: result.department,
      schema: result.schema,
    }

    return NextResponse.json({ form })
  } catch (error) {
    console.error('Error fetching form:', error)
    return NextResponse.json({ error: 'Failed to fetch form' }, { status: 500 })
  }
}