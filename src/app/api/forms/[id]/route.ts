import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

// GET - Fetch a form by id (owner/admin only)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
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

    // Get the form with requisition ownership info
    const { data: form, error: fetchError } = await adminClient
      .from('form_schemas')
      .select(`
        *,
        job_requisitions!inner (user_id)
      `)
      .eq('id', id)
      .single()

    if (fetchError || !form) {
      return NextResponse.json(
        { error: 'Form not found' },
        { status: 404 }
      )
    }

    // Check permission: must be owner or admin
    const isOwner = form.job_requisitions?.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to view this form' },
        { status: 403 }
      )
    }

    return NextResponse.json({ form })
  } catch (error) {
    console.error('Error fetching form:', error)
    return NextResponse.json(
      { error: 'Failed to fetch form' },
      { status: 500 }
    )
  }
}

// PATCH - Update a form schema (owner/admin only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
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

    // Get the form and check ownership
    const { data: form, error: fetchError } = await adminClient
      .from('form_schemas')
      .select(`
        *,
        job_requisitions!inner (user_id)
      `)
      .eq('id', id)
      .single()

    if (fetchError || !form) {
      return NextResponse.json(
        { error: 'Form not found' },
        { status: 404 }
      )
    }

    // Check permission: must be owner or admin
    const isOwner = form.job_requisitions?.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to edit this form' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { schema, job_title, department } = body

    if (!schema) {
      return NextResponse.json(
        { error: 'Schema is required' },
        { status: 400 }
      )
    }

    // Validate schema has required structure
    if (!schema.fields || !Array.isArray(schema.fields)) {
      return NextResponse.json(
        { error: 'Schema must have a fields array' },
        { status: 400 }
      )
    }

    // Build update object
    const updateData: Record<string, unknown> = { schema }
    if (job_title) updateData.job_title = job_title
    if (department) updateData.department = department

    // Update form
    const { data: updatedForm, error: updateError } = await adminClient
      .from('form_schemas')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (updateError) throw updateError

    return NextResponse.json({ form: updatedForm })
  } catch (error) {
    console.error('Error updating form:', error)
    return NextResponse.json(
      { error: 'Failed to update form' },
      { status: 500 }
    )
  }
}

