import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'
    const adminClient = createAdminClient()

    const { data: requisition, error: fetchError } = await adminClient
      .from('job_requisitions')
      .select(`
        *,
        form_schemas (id, slug, is_published, job_title)
      `)
      .eq('id', id)
      .single()

    if (fetchError || !requisition) {
      return NextResponse.json(
        { error: 'Requisition not found' },
        { status: 404 }
      )
    }

    const isOwner = requisition.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to view this requisition' },
        { status: 403 }
      )
    }

    return NextResponse.json({ requisition })
  } catch (error) {
    console.error('Error fetching requisition:', error)
    return NextResponse.json(
      { error: 'Failed to fetch requisition' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const supabase = await createClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'
    const adminClient = createAdminClient()

    const { data: requisition, error: fetchError } = await adminClient
      .from('job_requisitions')
      .select('id, user_id')
      .eq('id', id)
      .single()

    if (fetchError || !requisition) {
      return NextResponse.json(
        { error: 'Requisition not found' },
        { status: 404 }
      )
    }

    const isOwner = requisition.user_id === user.id
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to edit this requisition' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { salary_min, salary_max, booking_link } = body

    // booking_link-only update
    if (booking_link !== undefined && salary_min === undefined && salary_max === undefined) {
      if (booking_link !== null && typeof booking_link !== 'string') {
        return NextResponse.json({ error: 'booking_link must be a string or null' }, { status: 400 })
      }

      const { data: updated, error: updateError } = await adminClient
        .from('job_requisitions')
        .update({ booking_link: booking_link || null })
        .eq('id', id)
        .select()
        .single()

      if (updateError) throw updateError
      return NextResponse.json({ requisition: updated })
    }

    if (salary_min === undefined || salary_max === undefined) {
      return NextResponse.json(
        { error: 'salary_min and salary_max are required' },
        { status: 400 }
      )
    }

    const salaryMinNum = parseInt(salary_min)
    const salaryMaxNum = parseInt(salary_max)

    if (isNaN(salaryMinNum) || isNaN(salaryMaxNum)) {
      return NextResponse.json(
        { error: 'Salary values must be valid numbers' },
        { status: 400 }
      )
    }

    if (salaryMinNum < 0 || salaryMaxNum < 0) {
      return NextResponse.json(
        { error: 'Salary values cannot be negative' },
        { status: 400 }
      )
    }

    if (salaryMinNum > salaryMaxNum) {
      return NextResponse.json(
        { error: 'Minimum salary cannot exceed maximum salary' },
        { status: 400 }
      )
    }

    const { data: updated, error: updateError } = await adminClient
      .from('job_requisitions')
      .update({ salary_min: salaryMinNum, salary_max: salaryMaxNum })
      .eq('id', id)
      .select()
      .single()

    if (updateError) throw updateError

    return NextResponse.json({ requisition: updated })
  } catch (error) {
    console.error('Error updating requisition:', error)
    return NextResponse.json(
      { error: 'Failed to update requisition' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'people_ops_admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await params
  const adminClient = createAdminClient()
  const { error } = await adminClient.from('job_requisitions').delete().eq('id', id)
  if (error) return NextResponse.json({ error: 'Failed to delete' }, { status: 500 })
  return NextResponse.json({ success: true })
}
