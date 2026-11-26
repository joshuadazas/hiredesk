import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const supabase = createAdminClient()

    const { data, error } = await supabase
      .from('form_schemas')
      .select('id, slug, job_title, department, schema, is_published')
      .eq('slug', slug)
      .eq('is_published', true)
      .single()

    if (error || !data) {
      return NextResponse.json({ error: 'Form not found' }, { status: 404 })
    }

    const form = {
      id: data.id,
      slug: data.slug,
      job_title: data.job_title,
      department: data.department,
      schema: data.schema,
    }

    return NextResponse.json({ form })
  } catch (error) {
    console.error('Error fetching form:', error)
    return NextResponse.json({ error: 'Failed to fetch form' }, { status: 500 })
  }
}