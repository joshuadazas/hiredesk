import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { LIMITS } from '@/config/limits'
import { rateLimit, rateLimitResponse } from '@/lib/rate-limit'

function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const year = new Date().getFullYear()
  const random = Math.random().toString(36).substring(2, 6)
  return `${base}-${year}-${random}`
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const rl = await rateLimit({
      key: `forms:user:${user.id}`,
      limit: LIMITS.FORMS_PER_USER_HOUR,
      windowSeconds: LIMITS.RATE_LIMIT_WINDOW_SECONDS,
    })
    if (!rl.ok) {
      return rateLimitResponse(rl.retryAfter)
    }

    const body = await request.json()
    const { requisition_id, schema } = body

    if (!requisition_id || !schema) {
      return NextResponse.json(
        { error: 'Requisition ID and schema are required' },
        { status: 400 }
      )
    }

    // Get user's role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'
    const adminClient = createAdminClient()

    // Check requisition ownership (owner or admin can create forms)
    const { data: requisition, error: reqError } = await adminClient
      .from('job_requisitions')
      .select('user_id')
      .eq('id', requisition_id)
      .single()

    if (reqError || !requisition) {
      return NextResponse.json(
        { error: 'Requisition not found' },
        { status: 404 }
      )
    }

    const isOwner = requisition.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to create a form for this requisition' },
        { status: 403 }
      )
    }

    const slug = generateSlug(schema.job_title)

    const { data, error } = await adminClient
      .from('form_schemas')
      .insert({
        requisition_id,
        job_title: schema.job_title,
        department: schema.department,
        slug,
        schema,
        is_published: false
      })
      .select()
      .single()

    if (error) throw error

    // Update requisition status
    await adminClient
      .from('job_requisitions')
      .update({ status: 'form_generated' })
      .eq('id', requisition_id)

    return NextResponse.json({ form: data })
  } catch (error) {
    console.error('Error creating form:', error)
    return NextResponse.json(
      { error: 'Failed to create form' },
      { status: 500 }
    )
  }
}
